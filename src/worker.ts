import {
  adjust,
  contextOnly,
  daily,
  dueCards,
  emptyConfig,
  ensureCard,
  feedback,
  gradeCard,
  initial,
  isExcluded,
  levelDefaults,
  recordExposure,
  recordProbe,
  sensitive,
  shouldProtect,
  skillNames,
  type Config,
  type Controls,
  type Data,
  type Lesson,
  type Line,
  type PageInfo,
  type Task,
} from './model.ts'
import { correctionKey, lookup, makeLine, planKey } from './offline.ts'
import {
  candidates,
  invoke,
  learnerContext,
  memoryFor,
  parseJSON,
  requireAccess,
  serverOrigin,
  storageConsent,
} from './remote.ts'
import { mergeCards, restore } from './backup.ts'

const local = chrome.storage.local
const session = chrome.storage.session
const extensionRoot = chrome.runtime.getURL('')
const siteOf = (url = '') => {
  try {
    const target = new URL(url)
    return /^https?:$/.test(target.protocol) ? target.hostname : ''
  } catch {
    return ''
  }
}
const defaultControl: Controls = { global: false, sites: [], muted: [] }
let data: Data, config: Config, controls: Controls
let startup: Promise<void> | undefined
let writes = Promise.resolve()
let replacingData = false
const openPages = new Map<number, AbortController>()
const memoryCache = new Map<string, Line>()
type Payload = Record<string, any>
function ready() {
  return (startup ??= (async () => {
    if (local.setAccessLevel) await local.setAccessLevel({ accessLevel: 'TRUSTED_CONTEXTS' })
    const saved = (await local.get(['data', 'config', 'controls'])) as {
      data?: Data
      config?: Config
      controls?: Controls
    }
    data = { ...initial(), ...saved.data }
    config = saved.config || emptyConfig()
    controls = saved.controls || structuredClone(defaultControl)
  })())
}
function queueWrite(write: () => Promise<void>) {
  const commit = writes.then(write)
  writes = commit.catch(() => {})
  return commit
}
function persist(what: 'data' | 'controls' | 'config' = 'data') {
  if (what === 'data') data.changed = Date.now()
  return queueWrite(() =>
    local.set({ [what]: what === 'data' ? data : what === 'config' ? config : controls }),
  )
}
async function onTab(id: number, action: string, extra: Payload = {}) {
  try {
    return await chrome.tabs.sendMessage(id, { readweave: action, ...extra })
  } catch {
    return undefined
  }
}
const slot = (id: number) => 'scope:' + id
const articleSlot = (id: number) => 'article:' + id
const focusSlot = (id: number) => 'focus:' + id
async function getSession(key: string): Promise<any> {
  return (await session.get(key))[key]
}
async function activeTab(id?: number) {
  if (id !== undefined) {
    try {
      return await chrome.tabs.get(id)
    } catch {
      return
    }
  }
  return (await chrome.tabs.query({ currentWindow: true, active: true }))[0]
}
function privateMode(tab?: chrome.tabs.Tab) {
  return !!(tab?.incognito || data.profile.privateMode)
}
function safeVoice(tab?: chrome.tabs.Tab) {
  return { ...data.profile.voice, remote: data.profile.voice.remote && !privateMode(tab) }
}
function pageSettings(tab: chrome.tabs.Tab) {
  const site = siteOf(tab.url)
  const profile = data.profile
  return {
    profile: {
      voice: safeVoice(tab),
      checks: profile.checks,
      aid: profile.aid,
      level: profile.level,
      interfaceText: profile.interfaceText,
      privateMode: privateMode(tab),
      remotePages: profile.remotePages && !privateMode(tab) && candidates(config, 'rewrite').length > 0,
    },
    blocked: controlsFor(site, 'blocked'),
    included: controlsFor(site, 'included'),
  }
}
function controlsFor(site: string, field: 'blocked' | 'included') {
  return Object.hasOwn(data[field], site) ? data[field][site] : []
}
async function determineScope(tab: chrome.tabs.Tab) {
  const site = siteOf(tab.url)
  if (!site || isExcluded(site, data.profile)) return null
  const entry = await getSession(slot(tab.id!))
  if (entry?.scope === 'tab') return 'tab'
  if (controls.muted.includes(site)) return null
  if (controls.sites.includes(site)) return 'site'
  if (controls.global) return 'global'
  return null
}
async function getInfo(tab?: chrome.tabs.Tab): Promise<PageInfo> {
  const site = siteOf(tab?.url)
  const excluded = !!site && isExcluded(site, data.profile)
  const active = tab?.id && site ? await onTab(tab.id, 'state') : null
  return {
    active: !!active?.active,
    allowed: !!site && !excluded,
    excluded,
    site,
    title: tab?.title || '',
    privacy: privateMode(tab),
    scope: active?.scope || 'page',
    status: active?.status || '',
    count: active?.count || 0,
    markers: active?.markers || 0,
  }
}
function remoteSignal(tab?: chrome.tabs.Tab) {
  const id = tab?.id ?? -1
  let controller = openPages.get(id)
  if (!controller) {
    controller = new AbortController()
    openPages.set(id, controller)
  }
  return controller.signal
}
function checkRemote(signal: AbortSignal) {
  if (signal.aborted || replacingData || data.profile.privateMode) throw Error('远程请求已停止')
}
function stopRemote(id: number) {
  openPages.get(id)?.abort()
  openPages.delete(id)
}
function stopAllRemote() {
  for (const id of openPages.keys()) stopRemote(id)
  memoryCache.clear()
}
async function stop(id: number) {
  stopRemote(id)
  await onTab(id, 'stop')
  await session.remove([articleSlot(id), focusSlot(id)])
}
async function start(tab: chrome.tabs.Tab, scope: string) {
  const id = tab.id!,
    site = siteOf(tab.url)
  if (!site || isExcluded(site, data.profile)) throw Error('此页不可开启：请查看网站排除规则或浏览器限制')
  if (!(await onTab(id, 'state'))) {
    try {
      await chrome.scripting.executeScript({ target: { tabId: id }, files: ['inject.js'] })
    } catch {
      throw Error('浏览器不允许在此页运行。请打开普通网页，再点击扩展图标授权。')
    }
  }
  const current = await chrome.tabs.get(id)
  if (current.url !== tab.url) throw Error('网页已跳转，请在新页面上重新开启')
  const result = await onTab(id, 'start', { ...pageSettings(current), scope })
  if (!result?.active) throw Error('当前文档不支持网页增强，请刷新后重试')
  return result
}
async function setScope(tab: chrome.tabs.Tab, scope: string) {
  const site = siteOf(tab.url),
    id = tab.id!
  if (!site || !['page', 'site', 'tab', 'global', 'off'].includes(scope)) throw Error('请在普通网页上操作')
  if (scope === 'off') stopRemote(id)
  const last = await getInfo(tab)
  if (scope === 'off') {
    if (last.scope === 'global') controls.global = false
    if (last.scope === 'site') controls.sites = controls.sites.filter((item) => item !== site)
    if (controls.global && !controls.muted.includes(site)) controls.muted.push(site)
    await session.remove(slot(id))
    await stop(id)
    await persist('controls')
    if (last.scope === 'global' || last.scope === 'site') await refreshOpen(true)
  } else {
    await start(tab, scope)
    if (scope === 'global') controls.global = true
    if (scope === 'site' && !controls.sites.includes(site)) controls.sites.push(site)
    if (scope === 'site' || scope === 'global')
      controls.muted = controls.muted.filter((value) => value !== site)
    if (scope === 'tab') await session.set({ [slot(id)]: { scope } })
    else await session.remove(slot(id))
    await persist('controls')
    if (scope === 'global' || scope === 'site') await refreshOpen(false)
  }
  return getInfo(tab)
}
async function refreshOpen(stopUnmatched = false) {
  const tabs = await chrome.tabs.query({})
  await Promise.allSettled(
    tabs
      .filter((tab) => tab.id && siteOf(tab.url))
      .map(async (tab) => {
        const scope = await determineScope(tab),
          state = await onTab(tab.id!, 'state')
        if (state?.active) {
          if (
            isExcluded(siteOf(tab.url), data.profile) ||
            (!scope && stopUnmatched && ['global', 'site', 'tab'].includes(state.scope))
          )
            await stop(tab.id!)
          else if (scope && scope !== state.scope && state.scope !== 'page') await start(tab, scope)
          else await onTab(tab.id!, 'settings', pageSettings(tab))
        } else if (scope && tab.status === 'complete') await start(tab, scope)
      }),
  )
}
chrome.tabs.onUpdated.addListener((id, change, tab) => {
  if (change.status === 'loading') {
    stopRemote(id)
    void session.remove([articleSlot(id), focusSlot(id)])
  }
  if (change.status === 'complete' && siteOf(tab.url))
    void ready()
      .then(async () => {
        const scope = await determineScope(tab)
        if (scope && !(await onTab(id, 'state'))?.active) await start(tab, scope)
      })
      .catch(() => {})
})
chrome.tabs.onRemoved.addListener((id) => {
  stopRemote(id)
  void session.remove([slot(id), articleSlot(id), focusSlot(id)])
})
chrome.permissions.onRemoved.addListener((removed) => {
  stopAllRemote()
  void ready().then(async () => {
    const patterns = removed.origins || []
    if (!patterns.length) return
    const all = patterns.some((pattern) => pattern.includes('://*/') || pattern === '<all_urls>')
    const names = patterns.map((pattern) => siteOf(pattern)).filter(Boolean)
    if (all) {
      controls.global = false
      controls.sites = []
      controls.muted = []
    } else controls.sites = controls.sites.filter((site) => !names.includes(site))
    await persist('controls')
    for (const tab of await chrome.tabs.query({}))
      if (tab.id && (all || !tab.url || names.includes(siteOf(tab.url)))) {
        await session.remove(slot(tab.id))
        await stop(tab.id)
      }
  })
})

async function ask(task: Task, input: unknown, signal: AbortSignal, audio?: string, providerId?: string) {
  checkRemote(signal)
  const list = providerId
    ? config.providers.filter((provider) => provider.id === providerId)
    : candidates(config, task)
  if (!list.length) throw Error('离线模式：请先在「阅读偏好 → 远程模型」配置支持此任务的服务')
  const errors = []
  for (const provider of list) {
    checkRemote(signal)
    const usage = (config.usage[provider.id] ??= { requests: 0, failed: 0, tokens: 0 })
    usage.requests++
    let response
    try {
      response = await invoke(provider, task, input, audio, signal)
      checkRemote(signal)
      usage.tokens += response.tokens
      if (task === 'rewrite' && !providerId && !Array.isArray(parseJSON(response.text).items))
        throw Error('缺少改写结果')
    } catch (error) {
      checkRemote(signal)
      usage.failed++
      errors.push(`${provider.name}：${error instanceof Error ? error.message : '连接失败'}`)
      await persist('config')
      continue
    }
    await persist('config')
    checkRemote(signal)
    return { text: response.text, provider: provider.name }
  }
  checkRemote(signal)
  throw Error(errors.join('；') || '服务暂不可用')
}
async function processLines(message: Payload, tab?: chrome.tabs.Tab) {
  const sources: string[] = message.lines.slice(0, 20).map((text: string) => text.slice(0, 6000))
  const site = siteOf(tab?.url) || message.lessonSite || ''
  const locked = (index: number) => !!message.protected || !!message.protectedLines?.includes(index)
  const remote =
    data.profile.remotePages &&
    !privateMode(tab) &&
    !message.protected &&
    candidates(config, 'rewrite').length > 0
  const keys = sources.map(
    (source, index) => `${remote}/${locked(index)}/${planKey(data.profile)}/${correctionKey(source, site)}`,
  )
  const proposed = new Map<number, { text: string; reason: string }>()
  const batch = sources.flatMap((source, index) =>
    !remote ||
    locked(index) ||
    memoryCache.has(keys[index]) ||
    shouldProtect(source) ||
    sensitive(source) ||
    source.length < 8 ||
    source.length > 1600 ||
    data.corrections[correctionKey(source, site)] !== undefined
      ? []
      : [{ index, source }],
  )
  const signal = remoteSignal(tab)
  let notice = ''
  if (batch.length) {
    try {
      const reply = await ask('rewrite', { learner: learnerContext(data), items: batch }, signal)
      checkRemote(signal)
      const items = parseJSON(reply.text).items
      for (const item of items)
        if (batch.some((candidate) => candidate.index === item?.index) && typeof item.text === 'string')
          proposed.set(item.index, {
            text: item.text.trim(),
            reason: `${reply.provider} · ${String(item.reason || '分级改写').slice(0, 240)}`,
          })
      if (proposed.size !== batch.length) notice = '部分改写结果缺失，已使用离线规则'
    } catch (error) {
      notice = '已回退离线 · ' + (error instanceof Error ? error.message : '服务未响应')
    }
  }
  return Promise.all(
    sources.map(async (source, index) => {
      const key = keys[index]
      const cached = !signal.aborted && !privateMode(tab) && memoryCache.get(key)
      if (cached) return cached
      const line = await makeLine(source, data, locked(index), proposed.get(index), notice, site)
      if (signal.aborted)
        return makeLine(source, data, locked(index), undefined, '已停止远程请求，仅使用离线规则', site)
      if (!notice && !privateMode(tab) && !sensitive(source)) {
        if (memoryCache.size >= 600) memoryCache.delete(memoryCache.keys().next().value!)
        memoryCache.set(key, line)
      }
      return line
    }),
  )
}
async function manageCard(message: Payload, site: string) {
  const { action, entry, context = { text: '' } } = message
  if (
    [context.text, context.original, entry?.word, entry?.meaning, message.meaning].some((value) =>
      sensitive(value || ''),
    )
  )
    throw Error('为保护隐私，这段内容不会保存')
  let card = entry
    ? ensureCard(data, entry, { ...context, site: site || context.site }, action !== 'lookup')
    : data.cards[message.id]
  if (!card || !card.id.startsWith('w:')) throw Error('未找到词条')
  if (action === 'lookup') {
    card.lookups++
    daily(data).lookups++
    daily(data).assisted++
    if (card.lookups > 1 && card.lookups % 3 === 0 && card.pinned !== 'known')
      adjust(data.profile, -0.25, 'support')
  } else if (action === 'grade') {
    if (![0, 1, 2, 3].includes(message.grade) || !Object.hasOwn(skillNames, message.skill))
      throw Error('无效的练习结果')
    gradeCard(data, card, message.grade, message.skill, !!message.verified)
  } else if (action === 'pin') {
    card.pinned = ['known', 'learn'].includes(message.pin) ? message.pin : undefined
    if (message.pin === 'learn') card.due = Date.now()
  } else if (action === 'edit') {
    if (message.note !== undefined) card.note = String(message.note).slice(0, 2000)
    if (message.meaning !== undefined) {
      card.meaning = String(message.meaning).trim().slice(0, 520)
      data.corrections[card.id] = card.meaning
    }
  } else if (action === 'remove') {
    delete data.cards[card.id]
    delete data.corrections[card.id]
  }
  card.updated = Date.now()
  memoryCache.clear()
  await persist()
  return card
}
async function openCenter(route: string, tabId?: number) {
  const target =
    route === 'side'
      ? `side.html${tabId ? `?tab=${tabId}` : ''}`
      : `center.html${tabId ? `?tab=${tabId}` : ''}#${route}`
  await chrome.tabs.create({ url: chrome.runtime.getURL(target) })
}
async function webdav(mode: string, signal: AbortSignal) {
  const { url, user, password } = config.webdav
  const origin = serverOrigin(url)
  await requireAccess(origin, storageConsent)
  checkRemote(signal)
  const auth = btoa(
    Array.from(new TextEncoder().encode(`${user}:${password}`), (byte) => String.fromCharCode(byte)).join(''),
  )
  const put = mode === 'push'
  const response = await fetch(url, {
    method: put ? 'PUT' : 'GET',
    headers: { Authorization: `Basic ${auth}`, ...(put ? { 'Content-Type': 'application/json' } : {}) },
    body: put ? JSON.stringify(data) : undefined,
    cache: 'no-store',
    credentials: 'omit',
    redirect: 'error',
    signal: AbortSignal.any([signal, AbortSignal.timeout(25000)]),
  })
  checkRemote(signal)
  if (!response.ok) throw Error(`WebDAV 响应 ${response.status}，本地记录未修改`)
  if (!put) {
    const raw = await response.text()
    checkRemote(signal)
    if (raw.length > 32e6) throw Error('远端文件大于 32 MB')
    return restore(JSON.parse(raw))
  }
  await queueWrite(() => {
    checkRemote(signal)
    return local.set({ lastSync: Date.now() })
  })
  checkRemote(signal)
  return true
}
const pageActions = new Set([
  'lines',
  'lookup',
  'card',
  'feedback',
  'correct',
  'exposure',
  'focus',
  'reader',
  'capture',
  'area',
  'progress',
  'challenge',
  'open',
  'explain',
  'stopHere',
])
const privateWrites = new Set([
  'card',
  'feedback',
  'correct',
  'exposure',
  'capture',
  'area',
  'progress',
  'challenge',
  'reader',
  'explain',
  'coach',
  'practice',
  'speech',
  'sync',
  'import',
  'article',
  'restore',
  'test',
  'assessment',
])
async function handle(message: Payload, sender: chrome.runtime.MessageSender) {
  await ready()
  const { type } = message
  if (replacingData && type !== 'snapshot') throw Error('正在替换本机数据，请稍后重试')
  const trusted = sender.id === chrome.runtime.id && !!sender.url?.startsWith(extensionRoot)
  const sourceTab = trusted ? undefined : sender.tab
  if (!trusted && (!sourceTab?.id || sender.frameId !== 0 || !pageActions.has(type)))
    throw Error('不支持的请求')
  const site = siteOf(sourceTab?.url)
  if (!trusted && (!site || isExcluded(site, data.profile))) throw Error('当前网站已排除')
  if (privateMode(sender.tab) && privateWrites.has(type))
    throw Error('隐私模式下不记录、不上传，请先退出隐私模式')
  switch (type) {
    case 'snapshot': {
      let tab = await activeTab(message.tabId)
      if (!siteOf(tab?.url) && message.tabId === undefined && sender.url?.includes('side.html'))
        tab = await activeTab(await getSession('lastTab'))
      const tabId = tab?.id,
        info = await getInfo(tab)
      const lesson = tabId ? await getSession(articleSlot(tabId)) : undefined
      const focus = tabId ? await getSession(focusSlot(tabId)) : undefined
      const snapshot = privateMode(tab)
        ? { ...data, profile: { ...data.profile, voice: safeVoice(tab) } }
        : data
      return {
        data: snapshot,
        config,
        controls,
        info,
        tabId,
        url: tab?.url,
        lesson,
        focus,
        privateTab: !!tab?.incognito,
        lastSync: (await local.get('lastSync')).lastSync,
      }
    }
    case 'scope': {
      const tab = await activeTab(message.tabId)
      if (!tab || siteOf(tab.url) !== message.site) throw Error('目标网页已变化，请重新打开插件')
      return setScope(tab, message.scope)
    }
    case 'stopHere':
      await setScope(sourceTab!, 'off')
      return true
    case 'disableAll': {
      stopAllRemote()
      controls = structuredClone(defaultControl)
      await persist('controls')
      for (const tab of await chrome.tabs.query({})) if (tab.id) await stop(tab.id)
      await session.clear()
      return true
    }
    case 'operate': {
      if (!message.tabId) throw Error('没有目标页面')
      const result = await onTab(message.tabId, message.action, message.options)
      if (!result) throw Error('请先在普通网页上开启织读')
      if (result.error) throw Error(result.error)
      return result
    }
    case 'profile': {
      const patch = message.patch
      if (patch.level !== undefined && patch.level !== data.profile.level)
        Object.assign(data.profile, levelDefaults(patch.level))
      if (patch.goals && data.profile.goals.join() !== patch.goals.join())
        data.goalLog = [
          ...data.goalLog.slice(-19),
          `${new Date().toLocaleDateString()} · ${patch.goals.join(' / ')}`,
        ]
      Object.assign(data.profile, patch)
      stopAllRemote()
      if (data.profile.privateMode) {
        await session.remove(
          Object.keys(await session.get(null)).filter((key) => /^(focus|article):/.test(key)),
        )
      }
      await persist()
      await refreshOpen()
      return true
    }
    case 'assessment': {
      if (privateMode(sender.tab)) throw Error('隐私模式下不记录测试结果')
      recordProbe(data, message.answers)
      await persist()
      return true
    }
    case 'config': {
      for (const provider of message.config.providers) serverOrigin(provider.url)
      if (message.config.webdav.url) serverOrigin(message.config.webdav.url)
      stopAllRemote()
      config = { ...message.config, usage: config.usage }
      await persist('config')
      await refreshOpen()
      return true
    }
    case 'test':
      return ask(
        'explain',
        { selection: 'Please explain the word “read” in one short sentence.' },
        remoteSignal(sender.tab),
        undefined,
        message.id,
      )
    case 'lines':
      return processLines(message, sourceTab || sender.tab)
    case 'lookup':
      return lookup(message.word, message.text || '', data)
    case 'card':
      return manageCard(message, site)
    case 'feedback': {
      feedback(data, message.reason)
      memoryCache.clear()
      await persist()
      const { languageShare, aid } = data.profile
      return { languageShare, aid }
    }
    case 'correct': {
      const source = String(message.source).slice(0, 6000)
      if (sensitive(source) || (!message.clear && sensitive(String(message.replacement))))
        throw Error('隐私内容不能记录')
      const key = correctionKey(source, site)
      if (message.clear) delete data.corrections[key]
      else data.corrections[key] = String(message.replacement).slice(0, 6000)
      memoryCache.clear()
      await persist()
      return true
    }
    case 'exposure':
      recordExposure(data, message.info)
      await persist()
      return true
    case 'challenge':
      return dueCards(data).find((card) => card.meaning && card.examples.length)
    case 'area': {
      const field = message.mode === 'include' ? 'included' : 'blocked'
      const other = field === 'included' ? 'blocked' : 'included'
      data[other][site] = controlsFor(site, other).filter((rule) => rule !== message.selector)
      data[field][site] = [...new Set([...controlsFor(site, field), message.selector])].slice(-80)
      await persist()
      return pageSettings(sourceTab!)
    }
    case 'clearRules':
      data.blocked = {}
      data.included = {}
      data.corrections = {}
      memoryCache.clear()
      await persist()
      await refreshOpen()
      return true
    case 'focus': {
      const id = sourceTab?.id || message.tabId
      if (!privateMode(sourceTab) && id) {
        const focus = {
          ...message.focus,
          context: {
            ...contextOnly(message.focus.context),
            text: String(message.focus.selection || message.focus.context.text).slice(0, 2600),
          },
        }
        await session.set({ lastTab: id, [focusSlot(id)]: focus })
      }
      if (message.open) {
        if (chrome.sidePanel && id)
          try {
            await chrome.sidePanel.open({ tabId: id })
            return true
          } catch {}
        await openCenter('side', id)
      }
      return true
    }
    case 'reader':
    case 'capture': {
      const id = sourceTab!.id!
      const lesson: Lesson = { ...message.lesson, site, sourceTab: id, savedAt: 0 }
      const safe = lesson.paragraphs
        .slice(0, 1500)
        .map((text, index) => ({ text, locked: lesson.protectedLines?.includes(index) }))
        .filter((item) => !sensitive(item.text))
      lesson.paragraphs = safe.map((item) => item.text)
      lesson.protectedLines = safe.flatMap((item, index) => (item.locked ? [index] : []))
      if (!lesson.paragraphs.length) throw Error('没有可提取的正文')
      const existing = data.articles[lesson.id]
      const previous = await getSession(articleSlot(id))
      const recent = previous?.id === lesson.id ? previous : existing
      if (recent) {
        lesson.notes = recent.notes
        lesson.savedAt = recent.savedAt
        if (type === 'capture') lesson.position = recent.position
      }
      await session.set({ [articleSlot(id)]: lesson, lastTab: id })
      if (type === 'reader') await openCenter('reader', id)
      return true
    }
    case 'progress': {
      const id = message.tabId || sourceTab?.id
      const lesson: Lesson | undefined = id ? await getSession(articleSlot(id)) : undefined
      if (lesson && lesson.id === message.id) {
        lesson.position = message.position
        if (message.notes) lesson.notes = message.notes
        await session.set({ [articleSlot(id)]: lesson })
      }
      if (data.articles[message.id]) {
        data.articles[message.id].position = message.position
        if (message.notes) data.articles[message.id].notes = message.notes
        await persist()
      }
      if (trusted && id && message.jump)
        await onTab(id, 'jump', { position: message.position, id: message.id })
      return true
    }
    case 'article': {
      if (message.remove) delete data.articles[message.id]
      else {
        const lesson = message.lesson as Lesson
        data.articles[lesson.id] = { ...lesson, sourceTab: undefined, savedAt: Date.now() }
      }
      await persist()
      return true
    }
    case 'open':
      if (!trusted && !['home', 'review', 'settings', 'study', 'coach'].includes(message.route))
        throw Error('页面不可用')
      await openCenter(message.route, sourceTab?.id || message.tabId)
      return true
    case 'explain':
    case 'coach':
    case 'practice':
    case 'speech': {
      const text = String(message.text || '').slice(0, 12000)
      if (sensitive(text)) throw Error('疑似隐私内容，未发送')
      const signal = remoteSignal(sender.tab)
      const result = await ask(
        type,
        { learner: learnerContext(data), ...(type === 'coach' ? memoryFor(data) : {}), text },
        signal,
        message.audio,
      )
      checkRemote(signal)
      if (type === 'coach' && data.profile.coachMemory) {
        data.chats.push(
          { role: 'user', text: message.question || text, at: Date.now() },
          { role: 'assistant', text: result.text, at: Date.now() },
        )
        data.chats = data.chats.slice(-80)
        await persist()
      }
      checkRemote(signal)
      return result
    }
    case 'clearChats':
      stopAllRemote()
      data.chats = []
      await persist()
      return true
    case 'import': {
      if (
        !Array.isArray(message.rows) ||
        message.rows.length > 60000 ||
        message.rows.some((row: unknown) => !Array.isArray(row))
      )
        throw Error('词表结构无效或超过 60000 行')
      const cards = structuredClone(data.cards)
      const result = mergeCards(cards, message.rows)
      const original = data.cards
      data.cards = cards
      memoryCache.clear()
      try {
        await persist()
      } catch (error) {
        data.cards = original
        throw error
      }
      return result
    }
    case 'restore': {
      const next = restore(message.data)
      replacingData = true
      stopAllRemote()
      try {
        await writes
        await local.set({ data: next })
        data = next
        await session.clear()
      } finally {
        replacingData = false
      }
      await refreshOpen(true)
      return true
    }
    case 'sync':
      return webdav(message.mode, remoteSignal(sender.tab))
    case 'reset': {
      replacingData = true
      stopAllRemote()
      try {
        for (const tab of await chrome.tabs.query({})) if (tab.id) await stop(tab.id)
        await writes
        await local.clear()
        await session.clear()
        data = initial()
        config = emptyConfig()
        controls = structuredClone(defaultControl)
        const required = chrome.runtime.getManifest().host_permissions || []
        const grants = (await chrome.permissions.getAll()) as chrome.permissions.Permissions & {
          data_collection?: string[]
        }
        const origins = (grants.origins || []).filter((origin) => !required.includes(origin))
        if (origins.length) await chrome.permissions.remove({ origins })
        if (grants.data_collection?.length)
          await chrome.permissions.remove({
            data_collection: grants.data_collection,
          } as chrome.permissions.Permissions)
        return true
      } finally {
        replacingData = false
      }
    }
    default:
      throw Error('未知操作')
  }
}
chrome.runtime.onMessage.addListener((message, sender, reply) => {
  if (!message?.type || sender.id !== chrome.runtime.id) return
  void handle(message, sender).then(
    (value) => reply({ ok: true, value }),
    (error) => reply({ ok: false, error: error instanceof Error ? error.message : '操作失败' }),
  )
  return true
})
void ready()
