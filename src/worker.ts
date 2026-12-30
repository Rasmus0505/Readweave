import {
  asMode,
  contextOnly,
  daily,
  dueCards,
  dayKey,
  emptyConfig,
  ensureCard,
  feedback,
  gradeCard,
  initial,
  isExcluded,
  levelDefaults,
  recordExposure,
  recordProbe,
  recordTrail,
  sensitive,
  nextMode,
  shareOf,
  tune,
  skillNames,
  type Config,
  type Controls,
  type Data,
  type Lesson,
  type Line,
  type PageInfo,
  type Task,
} from './model.ts'
import { hanCount, type Unit } from './compose.ts'
import {
  correctionKey,
  labelName,
  lookup,
  makeLine,
  planKey,
  sentenceUnits,
  weaveParts,
  suggest,
  warmUp,
  type Around,
} from './offline.ts'
import { clearDictionaries, consult } from './dictionaries.ts'
import type { Answer, Asked, Woven } from './foreign.ts'
import { privateAddress } from './privacy.ts'
import { foreignChoices, plainCode, shapeOf, untag, type Shape } from './tongue.ts'
import {
  convert,
  engineState,
  figuresKept,
  forgetTranslations,
  hop,
  renewEngines,
  translate,
} from './translator.ts'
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
import { load, replace, write, type Dirty } from './store.ts'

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
// Paid rewrites outlive the marks drawn on them: looking up a word must not send the paragraph again.
const rewrites = new Map<string, { text: string; reason: string }>()
type Payload = Record<string, any>
function ready() {
  return (startup ??= (async () => {
    if (local.setAccessLevel) await local.setAccessLevel({ accessLevel: 'TRUSTED_CONTEXTS' })
    const saved = await load()
    data = saved.data
    config = saved.config
    controls = saved.controls || structuredClone(defaultControl)
    for (const [key, value] of Object.entries((await getSession('rewrites')) || {}))
      rewrites.set(key, value as { text: string; reason: string })
  })())
}
function queueWrite(write: () => Promise<void>) {
  const commit = writes.then(write)
  writes = commit.catch(() => {})
  return commit
}
const unsaved = new Set<Dirty>()
let saveTimer: ReturnType<typeof setTimeout> | undefined
function save(...dirty: Dirty[]) {
  for (const item of ['core', ...dirty] as Dirty[]) unsaved.add(item)
  clearTimeout(saveTimer)
  saveTimer = undefined
  return queueWrite(async () => {
    if (!unsaved.size) return
    const batch = new Set(unsaved)
    unsaved.clear()
    try {
      await write(data, batch)
    } catch (error) {
      for (const item of batch) unsaved.add(item)
      throw error
    }
  })
}
function saveSoon(...dirty: Dirty[]) {
  for (const item of dirty) unsaved.add(item)
  saveTimer ??= setTimeout(() => void save().catch(() => {}), 2500)
}
function persist(what: 'controls' | 'config') {
  return queueWrite(() => local.set({ [what]: what === 'config' ? config : controls }))
}
let rewriteTimer: ReturnType<typeof setTimeout> | undefined
function keepRewrites() {
  clearTimeout(rewriteTimer)
  rewriteTimer = setTimeout(
    () => void session.set({ rewrites: Object.fromEntries([...rewrites].slice(-300)) }).catch(() => {}),
    900,
  )
}
function forgetRewrites() {
  clearTimeout(rewriteTimer)
  rewrites.clear()
  void session.remove('rewrites')
}
async function onTab(id: number, action: string, extra: Payload = {}) {
  try {
    return await chrome.tabs.sendMessage(id, { readweave: action, ...extra })
  } catch {
    return undefined
  }
}
const needEngine = '还没有翻译引擎。点织读图标，下载一次就能用'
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
/** Text on these pages is rewritten with local engines only and never enters the reading record. */
function staysHere(tab?: chrome.tabs.Tab, message: Payload = {}) {
  if (message.local || privateMode(tab)) return true
  return !!siteOf(tab?.url) && privateAddress(tab!.url!, tab!.title, data.profile.localOnly)
}
let engineSeen = { ready: false, at: 0 }
async function engineReady() {
  if (data.profile.rewriteUnit === 'words') return false
  if (Date.now() - engineSeen.at > (engineSeen.ready ? 600_000 : 15_000))
    engineSeen = { ready: (await engineState()) === 'available', at: Date.now() }
  return engineSeen.ready
}
function safeVoice(tab?: chrome.tabs.Tab) {
  return { ...data.profile.voice, remote: data.profile.voice.remote && !privateMode(tab) }
}
function pageSettings(tab: chrome.tabs.Tab) {
  const site = siteOf(tab.url)
  const profile = data.profile
  const whole: Shape | undefined =
    profile.mode === 'full' ? (profile.fullChinese === 'hover' ? 'english' : 'pair') : undefined
  return {
    profile: {
      voice: safeVoice(tab),
      checks: profile.checks,
      aid: profile.aid,
      theme: profile.theme,
      markStyle: profile.markStyle,
      dock: profile.dock,
      level: profile.level,
      interfaceText: profile.interfaceText,
      originalOnly: profile.originalOnly,
      hoverHints: profile.hoverHints,
      privateMode: privateMode(tab),
      mode: profile.mode,
      plan: planKey(profile),
      dailyDrill: profile.dailyDrill,
      changeStyle: profile.changeStyle,
      dockOn: profile.dockOn,
      pairEnglish: profile.pairEnglish,
      pairBlur: profile.pairBlur,
      selectTranslate: profile.selectTranslate,
      writeHelp: profile.writeHelp,
      subtitles: profile.subtitles,
      webDicts: profile.webDicts,
      foreignPages: profile.foreignPages,
      foreignShape: shapeOf(profile.foreignPages, shareOf(profile), whole),
      wholeShape: whole,
      wholeBlur: profile.mode === 'full' && profile.fullChinese === 'blur',
      remotePages:
        !profile.originalOnly &&
        !staysHere(tab) &&
        profile.remotePages &&
        candidates(config, 'rewrite').length > 0,
    },
    local: staysHere(tab),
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
    changed: active?.changed || 0,
    resting: !!active?.resting,
    tongue: active?.tongue,
    missing: active?.missing,
    busy: active?.busy,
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
/** The icon shows how many places changed on this page, or that the page is switched off. */
async function badge(tabId: number, state: '' | 'on' | 'off', count = 0) {
  try {
    await chrome.action.setBadgeBackgroundColor({ tabId, color: state === 'off' ? '#c9d0c6' : '#b5ec5a' })
    if (chrome.action.setBadgeTextColor) await chrome.action.setBadgeTextColor({ tabId, color: '#0f2a21' })
    await chrome.action.setBadgeText({
      tabId,
      text: state === 'off' ? '关' : !state ? '' : count > 999 ? '999' : count ? String(count) : '开',
    })
  } catch {}
}
async function stop(id: number) {
  stopRemote(id)
  void badge(id, '')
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
  void badge(id, 'on', result.changed)
  return result
}
async function setScope(tab: chrome.tabs.Tab, scope: string) {
  const site = siteOf(tab.url),
    id = tab.id!
  if (!site || !['page', 'site', 'tab', 'global', 'mute', 'off'].includes(scope))
    throw Error('请在普通网页上操作')
  if (scope === 'off' || scope === 'mute') stopRemote(id)
  const last = await getInfo(tab)
  if (scope === 'off' || scope === 'mute') {
    // Switching one site off never touches the others. All of them have their own switch.
    if (last.scope === 'site' || scope === 'mute')
      controls.sites = controls.sites.filter((item) => item !== site)
    if (controls.global && !controls.muted.includes(site)) controls.muted.push(site)
    await session.remove(slot(id))
    await stop(id)
    await keepControls()
    await refreshOpen(true)
    if (controls.muted.includes(site)) await rest(tab)
  } else {
    await start(tab, scope)
    if (scope === 'global') controls.global = true
    if (scope === 'site' && !controls.sites.includes(site)) controls.sites.push(site)
    if (scope === 'site' || scope === 'global')
      controls.muted = controls.muted.filter((value) => value !== site)
    if (scope === 'tab') await session.set({ [slot(id)]: { scope } })
    else await session.remove(slot(id))
    await keepControls()
    if (scope === 'global' || scope === 'site') await refreshOpen(false)
  }
  return getInfo(tab)
}
/** Original page, with the switch left in the corner. */
async function rest(tab: chrome.tabs.Tab) {
  if (!data.profile.dockOn || !tab.id) return
  await onTab(tab.id, 'rest', { ...pageSettings(tab), scope: 'global', muted: true })
  void badge(tab.id, 'off')
}
/** Turns a page back on in the widest way that is already allowed. */
async function resume(tab: chrome.tabs.Tab) {
  const site = siteOf(tab.url)
  if (controls.muted.includes(site)) {
    controls.muted = controls.muted.filter((value) => value !== site)
    await keepControls()
    await refreshOpen(false, site)
  }
  await start(tab, (await determineScope(tab)) || 'page')
}
/** Lets chosen pages start by themselves before they finish loading. */
async function registerPages() {
  const scripting = chrome.scripting
  if (!scripting.registerContentScripts) return
  const wanted = controls.global
    ? ['http://*/*', 'https://*/*']
    : controls.sites.flatMap((site) => [`http://${site}/*`, `https://${site}/*`])
  const matches = []
  for (const origin of wanted)
    if (await chrome.permissions.contains({ origins: [origin] })) matches.push(origin)
  try {
    const existing = await scripting.getRegisteredContentScripts({ ids: ['weave'] })
    if (existing.length) await scripting.unregisterContentScripts({ ids: ['weave'] })
    if (matches.length)
      await scripting.registerContentScripts([
        { id: 'weave', js: ['inject.js'], matches, runAt: 'document_end', persistAcrossSessions: true },
      ])
  } catch {}
}
async function keepControls() {
  await persist('controls')
  await registerPages()
}
/** Pages switched off by hand stay off, unless the switch for their site or for everything was turned on. */
async function refreshOpen(stopUnmatched = false, wake: true | string = '') {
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
        } else if (state?.resting && wake !== true && wake !== siteOf(tab.url)) {
          if (isExcluded(siteOf(tab.url), data.profile) || !controls.global) await stop(tab.id!)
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
        const state = await onTab(id, 'state')
        if (scope && !state?.active && !state?.resting) await start(tab, scope)
        // A site that is switched off still gets its switch. The page script asks for it by itself.
        else if (!scope && !state && controls.global && controls.muted.includes(siteOf(tab.url)))
          await chrome.scripting.executeScript({ target: { tabId: id }, files: ['inject.js'] })
      })
      .catch(() => {})
})
chrome.tabs.onRemoved.addListener((id) => {
  stopRemote(id)
  void session.remove([slot(id), articleSlot(id), focusSlot(id)])
})
chrome.permissions.onAdded?.addListener(() => void ready().then(registerPages))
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
    await keepControls()
    for (const tab of await chrome.tabs.query({}))
      if (tab.id && (all || !tab.url || names.includes(siteOf(tab.url)))) {
        await session.remove(slot(tab.id))
        await stop(tab.id)
      }
  })
})

async function ask(
  task: Task,
  input: unknown,
  signal: AbortSignal,
  audio?: string,
  providerId?: string,
  onText?: (text: string) => void,
) {
  checkRemote(signal)
  const list = providerId
    ? config.providers.filter((provider) => provider.id === providerId)
    : candidates(config, task)
  if (!list.length) throw Error('离线模式：请先在「设置 → 远程模型」配置支持此任务的服务')
  const errors = []
  for (const provider of list) {
    checkRemote(signal)
    const usage = (config.usage[provider.id] ??= { requests: 0, failed: 0, tokens: 0 })
    usage.requests++
    let response
    try {
      response = await invoke(provider, task, input, audio, signal, onText)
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
const waiting = new Map<number, Promise<unknown>>()
/** One paragraph at a time per tab, because the on-device translator works through a single queue. */
function inTurn<Result>(id: number, work: () => Promise<Result>) {
  const next = (waiting.get(id) || Promise.resolve()).then(work, work)
  const settled = next.catch(() => {})
  waiting.set(id, settled)
  void settled.then(() => {
    if (waiting.get(id) === settled) waiting.delete(id)
  })
  return next
}
/**
 * Pages ask twice. The first answer uses the word list alone and is there at once. For lines marked `better`
 * the page asks again and gets the reader's AI service or the browser's own translator.
 */
async function processLines(message: Payload, tab?: chrome.tabs.Tab, webpage = false) {
  const sources: string[] = message.lines.slice(0, 20).map((text: string) => text.slice(0, 6000))
  const site = siteOf(tab?.url) || message.lessonSite || ''
  const labels = new Set<number>(message.labels || [])
  const around = (index: number): Around => {
    const [before = '', after = ''] = message.around?.[index] || []
    return [String(before).slice(-12), String(after).slice(0, 12)]
  }
  const originalOnly = !!message.originalOnly || (webpage && data.profile.originalOnly)
  const patient = !webpage || message.stage === 'better'
  const secret = staysHere(webpage ? tab : undefined, message) || (!webpage && privateMode(tab))
  const remote =
    !originalOnly && data.profile.remotePages && !secret && candidates(config, 'rewrite').length > 0
  const translates = !originalOnly && (await engineReady())
  const plan = planKey(data.profile)
  const keyOf = (index: number, best: boolean) =>
    `${best}/${originalOnly}/${remote}/${labels.has(index)}/${plan}/${around(index).join('|')}/${correctionKey(sources[index], site)}`
  const proposed = new Map<number, { text: string; reason: string }>()
  const rewriteKeys = sources.map((source, index) => `${plan}/${around(index).join('|')}\n${source}`)
  if (remote)
    for (const [index, key] of rewriteKeys.entries()) {
      const saved = rewrites.get(key)
      if (saved) proposed.set(index, saved)
    }
  const improvable = (index: number) =>
    !originalOnly &&
    !labels.has(index) &&
    !proposed.has(index) &&
    data.corrections[correctionKey(sources[index], site)] === undefined
  const sendable = (index: number) =>
    remote &&
    improvable(index) &&
    !sensitive(sources[index]) &&
    sources[index].length >= 8 &&
    sources[index].length <= 1600
  const translatable = (index: number) => translates && improvable(index) && hanCount(sources[index]) >= 6
  const signal = remoteSignal(tab)
  const finished = (index: number) => !secret && !signal.aborted && memoryCache.get(keyOf(index, true))
  let notice = ''
  if (patient) {
    const batch = sources.flatMap((source, index) =>
      sendable(index) && !finished(index)
        ? [{ index, source, before: around(index)[0], after: around(index)[1] }]
        : [],
    )
    if (batch.length)
      try {
        const reply = await ask('rewrite', { learner: learnerContext(data), items: batch }, signal)
        checkRemote(signal)
        for (const item of parseJSON(reply.text).items)
          if (batch.some((candidate) => candidate.index === item?.index) && typeof item.text === 'string') {
            const rewrite = {
              text: item.text.trim(),
              reason: `${reply.provider} · ${String(item.reason || '分级改写').slice(0, 240)}`,
            }
            proposed.set(item.index, rewrite)
            if (rewrites.size >= 600) rewrites.delete(rewrites.keys().next().value!)
            rewrites.set(rewriteKeys[item.index], rewrite)
          }
        keepRewrites()
        if (batch.some((item) => !proposed.has(item.index))) notice = '有几段没拿到 AI 改写，先用本机改写'
      } catch (error) {
        notice = '先用本机改写 · ' + (error instanceof Error ? error.message : 'AI 服务未响应')
      }
  }
  return Promise.all(
    sources.map(async (source, index) => {
      const done = finished(index)
      if (done) return done
      let sentences: Unit[] | undefined
      if (patient && translatable(index))
        sentences = await inTurn(tab?.id ?? -1, () =>
          sentenceUnits(
            source,
            data,
            (text) => {
              if (replacingData) throw Error('已停止')
              return translate(text, !secret)
            },
            around(index),
          ),
        ).catch(() => undefined)
      const stopped = patient && signal.aborted && proposed.has(index)
      const line = await makeLine(source, data, {
        remote: stopped ? undefined : proposed.get(index),
        sentences,
        notice: stopped ? '已停止远程请求，仅用本机改写' : notice,
        site,
        originalOnly,
        label: labels.has(index),
        around: around(index),
      })
      if (!patient) line.better = sendable(index) || translatable(index)
      if (!notice && !secret && !signal.aborted && !sensitive(source) && !line.better) {
        if (memoryCache.size >= 900) memoryCache.delete(memoryCache.keys().next().value!)
        memoryCache.set(keyOf(index, true), line)
      }
      return line
    }),
  )
}
/**
 * Chinese sentences for a page that is entirely in English. The reader's own service is told how hard the English
 * may be; whatever it does not answer goes through the translator on this device.
 */
async function processWhole(message: Asked & Payload, tab?: chrome.tabs.Tab): Promise<Answer> {
  const shape: Shape = message.shape === 'pair' ? 'pair' : 'english'
  const items = message.items.slice(0, 24).map((item) => ({
    ...item,
    parts: item.parts.slice(0, 80).map((text) => String(text).replace(/\s+/g, ' ').slice(0, 2000)),
  }))
  const secret = staysHere(tab, message)
  const state = await engineState()
  const remote = !secret && data.profile.remotePages && candidates(config, 'translate').length > 0
  if (state !== 'available' && !remote) return { missing: state }
  const said = new Map<string, string>()
  if (remote) {
    const send = [...new Set(items.flatMap((item) => item.parts))].filter((text) => !sensitive(text))
    try {
      if (send.length) {
        const { startingLevel, wordFrequencyBand } = learnerContext(data)
        const reply = await ask(
          'translate',
          { text: send.join('\n'), to: 'en', reader: { startingLevel, wordFrequencyBand } },
          remoteSignal(tab),
        )
        const output = reply.text.split('\n').filter((line) => line.trim())
        if (output.length === send.length) send.forEach((text, at) => said.set(text, output[at].trim()))
      }
    } catch (error) {
      if (state !== 'available') throw error
    }
  }
  const work = items.map((item) =>
    inTurn(tab?.id ?? -1, async () => {
      const parts = []
      for (const [at, source] of item.parts.entries()) {
        if (replacingData) throw Error('已停止')
        const usual = item.label && item.parts.length === 1 ? labelName(source) : undefined
        const english =
          usual ||
          said.get(source) ||
          (state === 'available' ? await hop(source, 'zh', 'en', !secret) : source)
        const safe = figuresKept(untag(source).text, untag(english).text)
        parts.push({ english: safe ? english : source, chinese: source, gap: item.gaps[at] })
      }
      const woven = await weaveParts(parts, data, shape, item.label)
      return { ...woven, short: undefined }
    }).catch(() => null),
  )
  return { items: await Promise.all(work) }
}
/**
 * Sentences of a page in a third language. English comes first; Chinese is made from it, only where this
 * reader is going to see it.
 */
async function processForeign(message: Asked & Payload, tab?: chrome.tabs.Tab): Promise<Answer> {
  const from = plainCode(String(message.from))
  if (from === 'zh') return processWhole(message, tab)
  const shape = ['english', 'mixed', 'pair'].includes(message.shape) ? message.shape : 'english'
  const items = message.items.slice(0, 24)
  const secret = staysHere(tab, message)
  const state = await engineState(from)
  const both = items.map((item) => shape !== 'english' || item.label)
  const remote = !secret && data.profile.remotePages && candidates(config, 'translate').length > 0
  if (state === 'available') {
    const chinese = (await engineState()) === 'available'
    let failed = ''
    const work = items.map((item, index) =>
      inTurn(tab?.id ?? -1, async () => {
        const parts = []
        for (const [at, source] of item.parts.slice(0, 80).entries()) {
          if (replacingData) throw Error('已停止')
          const english = await hop(String(source).slice(0, 2000), from, 'en', !secret)
          parts.push({
            english,
            // English alone is better than nothing when only the second step fails.
            chinese: both[index] && chinese ? await hop(english, 'en', 'zh', !secret).catch(() => '') : '',
            gap: item.gaps[at],
          })
        }
        // One sentence the engine cannot handle must not take the rest of the page with it.
        return weaveParts(parts, data, shape, item.label)
      }).catch((error) => {
        failed = error instanceof Error ? error.message : String(error)
        return null
      }),
    )
    const done = await Promise.all(work)
    if (done.some(Boolean) || !failed) return { items: done }
    if (!remote) return { items: done, failed }
  } else if (!remote) return { missing: state }
  const lines = items.flatMap((item, index) =>
    item.parts.map((text, at) => ({ index, at, text: String(text).replace(/\s+/g, ' ').slice(0, 2000) })),
  )
  const send = lines.filter((line) => !sensitive(line.text))
  const say = async (wanted: typeof send, to: string) => {
    const result = new Map<(typeof send)[number], string>()
    if (!wanted.length) return result
    const reply = await ask(
      'translate',
      { text: wanted.map((line) => line.text).join('\n'), to },
      remoteSignal(tab),
    )
    const output = reply.text.split('\n').filter((line) => line.trim())
    // Without one line for each line nobody can tell which translation belongs where.
    if (output.length === wanted.length) wanted.forEach((line, at) => result.set(line, output[at].trim()))
    return result
  }
  const [english, chinese] = await Promise.all([
    say(send, 'en'),
    say(
      send.filter((line) => both[line.index]),
      'zh',
    ),
  ])
  return {
    items: await Promise.all(
      items.map((item, index): Promise<Woven> | null => {
        const mine = lines.filter((line) => line.index === index)
        if (!mine.length || mine.some((line) => !english.has(line))) return null
        return weaveParts(
          mine.map((line) => ({
            english: english.get(line)!,
            chinese: chinese.get(line) || '',
            gap: item.gaps[line.at],
          })),
          data,
          shape,
          item.label,
        )
      }),
    ),
  }
}
function numbersOf(profile: Data['profile']) {
  const { languageShare, studyShare, lexical, syntax, span, aid } = profile
  return { languageShare, studyShare, lexical, syntax, span, aid }
}
async function undoGrade() {
  const last = await getSession('undo')
  if (!last || !data.cards[last.card.id]) throw Error('没有可以撤销的复习')
  data.cards[last.card.id] = last.card
  if (last.today) data.days[last.day] = last.today
  else delete data.days[last.day]
  Object.assign(data.profile, last.profile)
  await session.remove('undo')
  memoryCache.clear()
  await save('days', `card:${last.card.id}`)
  return last.card
}
async function lookupAll(word: string, text: string) {
  const entry = await lookup(word, text, data)
  entry.sources = await consult(entry, data.profile)
  entry.meaning ||= entry.sources[0].text.split('\n').slice(0, 3).join('\n').slice(0, 300)
  return entry
}
async function manageCard(message: Payload, site: string) {
  const { action, entry } = message
  // Words from a private page are kept without the sentence around them.
  const context = message.bare ? { text: '' } : message.context || { text: '' }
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
    if (data.profile.autoCollect && !card.saved && card.pinned !== 'known') {
      card.saved = true
      card.due = Date.now() + 6 * 3600_000
    }
    daily(data).lookups++
    daily(data).assisted++
    if (card.lookups > 1 && card.lookups % 3 === 0 && card.pinned !== 'known')
      tune(data.profile, -0.25, 'support')
  } else if (action === 'grade') {
    if (![0, 1, 2, 3].includes(message.grade) || !Object.hasOwn(skillNames, message.skill))
      throw Error('无效的练习结果')
    await session.set({
      undo: structuredClone({
        card,
        day: dayKey(),
        today: data.days[dayKey()],
        profile: numbersOf(data.profile),
      }),
    })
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
  await save('days', `card:${card.id}`)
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
  'hello',
  'mode',
  'translate',
  'resume',
  'changed',
  'foreign',
  'renew',
  'shape',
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
  'undo',
  'cards',
])
// Looks never change what is read or sent, so they must not interrupt a request in flight.
const cosmetic = new Set([
  'autoTune',
  'theme',
  'markStyle',
  'dock',
  'reader',
  'recallGoal',
  'rewards',
  'changeStyle',
  'dockOn',
  'pairBlur',
  'selectTranslate',
  'writeHelp',
  'subtitles',
  'dicts',
  'dictAuto',
  'webDicts',
])
async function handle(
  message: Payload,
  sender: chrome.runtime.MessageSender,
  onText?: (text: string) => void,
) {
  await ready()
  const { type } = message
  const tellPrivate = () => {
    throw Error('隐私模式下不记录、不上传，请先退出隐私模式')
  }
  if (replacingData && type !== 'snapshot') throw Error('正在替换本机数据，请稍后重试')
  const trusted = sender.id === chrome.runtime.id && !!sender.url?.startsWith(extensionRoot)
  const sourceTab = trusted ? undefined : sender.tab
  if (!trusted && (!sourceTab?.id || sender.frameId !== 0 || !pageActions.has(type)))
    throw Error('不支持的请求')
  const site = siteOf(sourceTab?.url)
  if (!trusted && (!site || isExcluded(site, data.profile))) throw Error('当前网站已排除')
  if (privateMode(sender.tab) && privateWrites.has(type)) tellPrivate()
  const secret = !trusted && staysHere(sourceTab, message)
  if (secret && ['explain', 'reader', 'capture'].includes(type))
    throw Error('这个页面的文字只留在本机，不发给 AI，也不进阅读记录')
  if (secret) message.bare = true
  switch (type) {
    case 'snapshot': {
      // Opening the popup usually comes right before reading starts.
      if (message.brief) warmUp()
      let tab = await activeTab(message.tabId)
      if (!siteOf(tab?.url) && message.tabId === undefined && sender.url?.includes('side.html'))
        tab = await activeTab(await getSession('lastTab'))
      const tabId = tab?.id,
        info = await getInfo(tab)
      const lesson = tabId ? await getSession(articleSlot(tabId)) : undefined
      const focus = tabId ? await getSession(focusSlot(tabId)) : undefined
      const profile = privateMode(tab) ? { ...data.profile, voice: safeVoice(tab) } : data.profile
      // The popup polls while it is open. It never needs the whole library.
      const snapshot = message.brief
        ? {
            ...data,
            profile,
            cards: {},
            articles: {},
            days: data.days[dayKey()] ? { [dayKey()]: data.days[dayKey()] } : {},
            chats: [],
            corrections: {},
            trail: [],
          }
        : { ...data, profile }
      return {
        data: snapshot,
        due: dueCards(data).length,
        rescue: (await local.get('rescuedAt')).rescuedAt,
        config,
        controls,
        info,
        tabId,
        url: tab?.url,
        lesson,
        focus,
        privateTab: !!tab?.incognito,
        engine: await engineState(),
        local: staysHere(tab),
        lastSync: (await local.get('lastSync')).lastSync,
      }
    }
    case 'scope': {
      const tab = await activeTab(message.tabId)
      if (!tab || siteOf(tab.url) !== message.site) throw Error('目标网页已变化，请重新打开插件')
      return setScope(tab, message.scope)
    }
    case 'hello': {
      const scope = await determineScope(sourceTab!)
      if (!scope && controls.global && data.profile.dockOn && controls.muted.includes(site)) {
        void badge(sourceTab!.id!, 'off')
        return { ...pageSettings(sourceTab!), scope: 'global', muted: true }
      }
      if (!scope) return null
      void badge(sourceTab!.id!, 'on')
      return { ...pageSettings(sourceTab!), scope }
    }
    case 'everywhere': {
      controls.global = !!message.on
      if (message.on) controls.muted = []
      await keepControls()
      await refreshOpen(!message.on, message.on ? true : '')
      return true
    }
    case 'mode': {
      data.profile.mode = asMode(message.mode)
      stopAllRemote()
      await save()
      await refreshOpen()
      return data.profile.mode
    }
    case 'renew':
      renewEngines()
      return true
    case 'tryPack': {
      const from = plainCode(String(message.from))
      renewEngines()
      return hop(String(message.text).slice(0, 200), from, 'en', false)
    }
    case 'engine':
      engineSeen.at = 0
      renewEngines()
      memoryCache.clear()
      await refreshOpen()
      return engineReady()
    case 'drill':
      data.drills = [...new Set([...data.drills, dayKey()])].slice(-400)
      await save()
      return true
    case 'changed':
      void badge(sourceTab!.id!, message.off ? 'off' : 'on', Number(message.count) || 0)
      return true
    case 'resume': {
      const tab = sourceTab || (await activeTab(message.tabId))
      if (!tab || !siteOf(tab.url)) throw Error('请在普通网页上操作')
      await resume(tab)
      return getInfo(tab)
    }
    case 'translate': {
      const text = String(message.text || '')
        .trim()
        .slice(0, 6000)
      const to = message.to === 'en' ? 'en' : 'zh'
      const from = plainCode(String(message.from || ''))
      const third = !!from && from !== 'zh' && from !== 'en'
      if (!text) throw Error('没有可以翻译的文字')
      const hidden = secret || privateMode(sender.tab)
      if (
        (!third || (await engineState(from)) === 'available') &&
        ((third && to === 'en') || (await engineState()) === 'available')
      )
        return { text: await convert(text, to, !hidden, from), by: '本机翻译' }
      // What someone types and what a video says stays on this computer.
      if (message.localOnly || hidden || !data.profile.remotePages || !candidates(config, 'translate').length)
        throw Error(third ? '还没有这种语言的翻译包' : needEngine)
      const reply = await ask('translate', { text, to }, remoteSignal(sender.tab))
      return { text: reply.text, by: reply.provider }
    }
    case 'foreign':
      return processForeign(message as Asked & Payload, sourceTab)
    case 'shape':
      if (!foreignChoices.includes(message.shape)) throw Error('不支持的显示方式')
      data.profile.foreignPages = message.shape
      stopAllRemote()
      await save()
      await refreshOpen()
      return true
    case 'stopHere':
      await setScope(sourceTab!, 'off')
      return true
    case 'disableAll': {
      stopAllRemote()
      controls = structuredClone(defaultControl)
      await keepControls()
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
      if (Object.keys(patch).every((key) => cosmetic.has(key))) {
        await save()
        if (!Object.keys(patch).every((key) => /^(?:reader|recallGoal|rewards)$/.test(key)))
          await refreshOpen()
        return true
      }
      stopAllRemote()
      if (data.profile.privateMode) {
        forgetRewrites()
        forgetTranslations()
        await session.remove(
          Object.keys(await session.get(null)).filter((key) => /^(focus|article):/.test(key)),
        )
      }
      await save()
      await refreshOpen()
      return true
    }
    case 'assessment': {
      if (privateMode(sender.tab)) throw Error('隐私模式下不记录测试结果')
      recordProbe(data, message.answers)
      await save('days')
      return true
    }
    case 'config': {
      for (const provider of message.config.providers) serverOrigin(provider.url)
      if (message.config.webdav.url) serverOrigin(message.config.webdav.url)
      stopAllRemote()
      forgetRewrites()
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
      return processLines(message, sourceTab || sender.tab, !trusted)
    case 'lookup':
      return lookupAll(message.word, message.text || '')
    case 'suggest':
      return suggest(String(message.query || ''))
    case 'card':
      return manageCard(message, site)
    case 'undo':
      return undoGrade()
    case 'cards': {
      const cards = (message.ids as string[]).map((id) => data.cards[id]).filter(Boolean)
      for (const card of cards) {
        if (message.action === 'remove') {
          delete data.cards[card.id]
          delete data.corrections[card.id]
        } else if (message.action === 'known' || message.action === 'learn') {
          card.pinned = message.action
          if (message.action === 'learn') card.due = Date.now()
        } else throw Error('未知的批量操作')
        card.updated = Date.now()
      }
      memoryCache.clear()
      await save(...cards.map((card): Dirty => `card:${card.id}`))
      return cards.length
    }
    case 'feedback': {
      feedback(data, message.reason)
      memoryCache.clear()
      await save()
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
      await save()
      return true
    }
    case 'exposure':
      recordExposure(data, message.info)
      if (data.profile.dailyDrill && !secret && Array.isArray(message.trail))
        recordTrail(
          data,
          message.trail
            .slice(0, 4)
            .map((item: Payload) => ({
              at: Date.now(),
              text: String(item.text).slice(0, 300),
              source: String(item.source).slice(0, 300),
              site,
              words: (item.words as string[]).slice(0, 4).map((word) => String(word).slice(0, 60)),
            }))
            .filter(
              (item: { text: string; source: string }) => !sensitive(item.text) && !sensitive(item.source),
            ),
        )
      saveSoon('core', 'days')
      return true
    case 'challenge':
      if (message.id) return data.cards[message.id]
      return dueCards(data).find((card) => card.meaning && card.examples.length)
    case 'area': {
      const field = message.mode === 'include' ? 'included' : 'blocked'
      const other = field === 'included' ? 'blocked' : 'included'
      data[other][site] = controlsFor(site, other).filter((rule) => rule !== message.selector)
      data[field][site] = [...new Set([...controlsFor(site, field), message.selector])].slice(-80)
      await save()
      return pageSettings(sourceTab!)
    }
    case 'clearRules':
      data.blocked = {}
      data.included = {}
      data.corrections = {}
      memoryCache.clear()
      await save()
      await refreshOpen()
      return true
    case 'focus': {
      const id = sourceTab?.id || message.tabId
      if (!privateMode(sourceTab) && id) {
        if (secret && !message.focus.entry) throw Error('这个页面的文字只留在本机，不能送到侧栏')
        const focus = {
          ...message.focus,
          selection: secret ? undefined : message.focus.selection,
          context: {
            ...contextOnly(secret ? { text: '' } : message.focus.context),
            text: secret ? '' : String(message.focus.selection || message.focus.context.text).slice(0, 2600),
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
        await save(`article:${message.id}`)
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
      await save(`article:${message.remove ? message.id : message.lesson.id}`)
      return true
    }
    case 'open':
      if (
        !trusted &&
        !/^(?:home|review|settings|study|coach|welcome\/3|pack\/[a-z]{2,3})$/.test(message.route)
      )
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
        undefined,
        onText,
      )
      checkRemote(signal)
      if (type === 'coach' && data.profile.coachMemory) {
        data.chats.push(
          { role: 'user', text: message.question || text, at: Date.now() },
          { role: 'assistant', text: result.text, at: Date.now() },
        )
        data.chats = data.chats.slice(-80)
        await save('chats')
      }
      checkRemote(signal)
      return result
    }
    case 'clearChats':
      stopAllRemote()
      data.chats = []
      await save('chats')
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
        await save('cards')
      } catch (error) {
        data.cards = original
        throw error
      }
      return result
    }
    case 'restore': {
      const rescued = message.rescue ? (await local.get('rescue')).rescue : undefined
      if (message.rescue && !rescued) throw Error('没有可以找回的旧数据')
      const next = restore(message.rescue ? rescued : message.data)
      replacingData = true
      stopAllRemote()
      try {
        await writes
        // Keep the library that is about to be replaced, so a wrong backup can be taken back.
        await local.set({ rescue: data, rescuedAt: Date.now() })
        unsaved.clear()
        await replace(next)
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
        unsaved.clear()
        clearTimeout(saveTimer)
        saveTimer = undefined
        forgetRewrites()
        await writes
        await local.clear()
        await session.clear()
        await clearDictionaries().catch(() => {})
        data = initial()
        config = emptyConfig()
        controls = structuredClone(defaultControl)
        forgetTranslations()
        await registerPages()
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
chrome.runtime.onConnect.addListener((port) => {
  if (port.name !== 'stream' || port.sender?.id !== chrome.runtime.id) return
  let open = true
  const post = (packet: Payload) => {
    if (open)
      try {
        port.postMessage(packet)
      } catch {
        open = false
      }
  }
  port.onDisconnect.addListener(() => {
    open = false
  })
  port.onMessage.addListener((message: Payload) => {
    if (!['explain', 'coach', 'practice'].includes(message?.type)) return
    void handle(message, port.sender!, (text) => post({ text })).then(
      (value) => post({ done: true, value }),
      (error) => post({ error: error instanceof Error ? error.message : '操作失败' }),
    )
  })
})
async function toggleReading(tab?: chrome.tabs.Tab) {
  await ready()
  const target = tab?.id ? tab : await activeTab()
  if (!target?.id || !siteOf(target.url)) return
  const state = await onTab(target.id, 'state')
  if (state?.active) {
    await onTab(target.id, 'rest', { ...pageSettings(target), scope: state.scope })
    void badge(target.id, 'off')
  } else await resume(target)
}
/** Both languages side by side, also on a page that was not switched on yet. */
async function pairPage(tab?: chrome.tabs.Tab) {
  await ready()
  const target = tab?.id ? tab : await activeTab()
  if (!target?.id || !siteOf(target.url)) return
  if (!(await onTab(target.id, 'state'))?.active) await resume(target)
  await onTab(target.id, 'pair')
}
chrome.commands?.onCommand.addListener((command, tab) => {
  if (command === 'toggle-reading') void toggleReading(tab).catch(() => {})
  if (command === 'pair-page') void pairPage(tab).catch(() => {})
  if (command === 'toggle-mode')
    void ready()
      .then(async () => {
        data.profile.mode = nextMode(data.profile.mode)
        stopAllRemote()
        await save()
        await refreshOpen()
      })
      .catch(() => {})
})
function buildMenus() {
  if (!chrome.contextMenus) return
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({ id: 'study', title: '用织读精读「%s」', contexts: ['selection'] })
    chrome.contextMenus.create({
      id: 'pair',
      title: '双语对照这一页',
      contexts: ['page'],
      documentUrlPatterns: ['http://*/*', 'https://*/*'],
    })
    chrome.contextMenus.create({
      id: 'toggle',
      title: '开启或关闭织读',
      contexts: ['page'],
      documentUrlPatterns: ['http://*/*', 'https://*/*'],
    })
  })
}
chrome.contextMenus?.onClicked.addListener((info, tab) => {
  if (info.menuItemId === 'toggle') void toggleReading(tab).catch(() => {})
  if (info.menuItemId === 'pair') void pairPage(tab).catch(() => {})
  if (info.menuItemId !== 'study' || !tab?.id || !info.selectionText) return
  // The side panel has to open inside this click, before anything is awaited.
  const opened = chrome.sidePanel?.open({ tabId: tab.id }).catch(() => openCenter('side', tab.id))
  void ready()
    .then(async () => {
      const text = info.selectionText!.trim().slice(0, 2600)
      if (sensitive(text)) return
      const word = /^[a-z'’ -]{1,60}$/i.test(text) && text.split(/\s+/).length <= 4
      const focus = {
        context: { text, site: siteOf(tab.url) },
        ...(word ? { entry: await lookupAll(text, text) } : { selection: text }),
      }
      if (!privateMode(tab)) await session.set({ lastTab: tab.id, [focusSlot(tab.id!)]: focus })
      if (!opened) await openCenter('side', tab.id)
    })
    .catch(() => {})
})
chrome.runtime.onInstalled.addListener((details) => {
  buildMenus()
  void ready().then(registerPages)
  if (details.reason === 'install')
    void ready().then(() => {
      if (!data.profile.initialized && !Object.keys(data.cards).length) return openCenter('welcome')
    })
})
void ready()
