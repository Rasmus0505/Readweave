import { render } from 'preact'
import { useState } from 'preact/hooks'
import {
  ArrowUpRight,
  BookOpen,
  Check,
  ChevronDown,
  EyeOff,
  Minimize2,
  MoreHorizontal,
  MousePointer2,
  Pause,
  Plus,
  Power,
  Settings2,
  Volume2,
  X,
} from 'lucide-preact'
import styles from './overlay.css'
import { request, speakableError } from './bridge.ts'
import {
  changes,
  counts,
  domainOf,
  hash,
  normalize,
  sensitive,
  sentences,
  type Card,
  type Context,
  type Entry,
  type Lesson,
  type Line,
  type Profile,
  type Scope,
} from './model.ts'
import { Speaker } from './speech.ts'

type Settings = { profile: Profile; blocked: string[]; included: string[]; scope: Scope }
type Fragment = {
  node: Text
  parent: Element
  source: string
  wrap?: HTMLSpanElement
  line?: Line
  pending?: boolean
  seen?: boolean
  reading?: boolean
}
type Bubble = {
  item?: Fragment
  box: DOMRect
  context: Context
  entry?: Entry
  selection?: string
  expanded: boolean
  why?: string
  source?: string
  term?: string
}
type Point = { element: Element; offset: number; node: Node }
const injected = globalThis as typeof globalThis & { __readweaveInstalled?: boolean }
if (!injected.__readweaveInstalled && document.documentElement instanceof HTMLElement) {
  injected.__readweaveInstalled = true
  install()
}

function install() {
  const ignored =
    'script,style,noscript,template,svg,math,canvas,iframe,video,audio,pre,code,kbd,samp,textarea,input,select,option,form,[contenteditable]:not([contenteditable="false"]),[role="textbox"],[role="combobox"],[aria-hidden="true"],[hidden],[inert],[translate="no"],.notranslate,[data-readweave-ignore],[data-rw-part],rw-assistant,[autocomplete],[role="dialog"],.monaco-editor,.CodeMirror,.katex,.MathJax,[data-private]'
  const chromeSelector =
    'header,nav,footer,aside,button,label,[role="menu"],[role="navigation"],[role="button"],[role="toolbar"]'
  const contentSelector =
    'article,main,[role="main"],p,li,h1,h2,h3,h4,h5,h6,blockquote,figcaption,section,dd,dt,[class*="comment" i],[class*="article" i],[class*="content" i],[class*="post" i]'
  const safetySelector =
    'blockquote,q,table,figure,cite,time,abbr,address,.reference,[role="table"],[data-no-rewrite]'
  const map = new Map<Text, Fragment>()
  const wrapped = new WeakMap<Element, Fragment>()
  const reasons = new WeakMap<Element, string>()
  const groups = new Map<Element, Set<Fragment>>()
  const ready = new Set<Fragment>()
  const readLater = new Set<Fragment>()
  const speaker = new Speaker()
  const host = document.createElement('rw-assistant')
  const shadow = host.attachShadow({ mode: 'closed' })
  const sheet = document.createElement('style')
  sheet.textContent = styles
  const root = document.createElement('div')
  root.id = 'weave'
  shadow.append(sheet, root)
  let active = false,
    scope: Scope = 'page',
    settings: Settings,
    epoch = 0,
    working = 0,
    markCount = 0,
    total = 0,
    lastError = '',
    lastURL = '',
    protectedPage = false
  let controller: AbortController,
    preload: IntersectionObserver,
    visible: IntersectionObserver,
    mutation: MutationObserver
  let bubble: Bubble | undefined,
    selection: Bubble | undefined,
    serial = 0,
    menu = false,
    mini = false,
    toast = '',
    mode = '',
    selected: Element | undefined,
    reading: Fragment | undefined,
    challenge: Card | undefined,
    answered = false
  let toastTimer = 0,
    hoverTimer = 0,
    hideTimer = 0,
    workTimer = 0,
    scanTimer = 0,
    readTimer = 0,
    scrollTimer = 0,
    clock = 0,
    challengeTimer = 0
  let readingSeconds = 0,
    lastInput = Date.now(),
    autoStarted = false,
    lastKey = '',
    pageLesson = '',
    lastActivity = 0
  const pendingScans = new Set<Node>()
  const shown = new Set<Fragment>()
  const clickGuard = () => {
    clearTimeout(hideTimer)
    hideTimer = 0
  }
  function state() {
    return {
      active,
      scope,
      status: lastError || (working ? '正在处理' : '就绪'),
      markers: markCount,
      count: total,
    }
  }
  function paint() {
    if (active) render(<Overlay />, root)
  }
  function notify(text: string) {
    toast = text
    clearTimeout(toastTimer)
    toastTimer = window.setTimeout(() => {
      toast = ''
      paint()
    }, 3800)
    paint()
  }
  function fail(error: unknown) {
    notify(speakableError(error))
  }
  function close() {
    serial++
    bubble = selection = undefined
    lastKey = ''
    clearTimeout(hoverTimer)
    clickGuard()
    paint()
  }
  function delayedClose() {
    clearTimeout(hideTimer)
    if (!bubble?.expanded && !selection) hideTimer = window.setTimeout(close, 320)
  }
  function collect() {
    return Array.from(map.values())
      .filter((item) => item.parent.isConnected && (item.wrap?.isConnected || item.node.isConnected))
      .sort((first, second) => {
        const one = first.wrap || first.node,
          two = second.wrap || second.node
        return one.compareDocumentPosition(two) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1
      })
  }
  function ruleMatch(element: Element, selectors: string[]) {
    return selectors.some((selector) => {
      try {
        return !!element.closest(selector)
      } catch {
        return false
      }
    })
  }
  function pageLocation() {
    return (
      location.origin +
      location.pathname +
      location.search +
      (/^#(?:!|\/)/.test(location.hash) ? location.hash : '')
    )
  }
  function syncLocation() {
    if (!active) return false
    if (lastURL === pageLocation()) return true
    const next = { ...settings }
    stop()
    if (scope === 'page') void request('stopHere').catch(() => {})
    else start(next)
    return false
  }
  function protectPage() {
    let path = location.pathname + ' ' + location.hash
    try {
      path = decodeURIComponent(path)
    } catch {}
    return (
      /\b(?:legal|contract|invoice|terms|checkout|payment|banking|account|patent|privacy policy|login|signin|password)\b|合同|财务报表|法律法规|隐私政策|支付|银行|发票|学术论文|用户协议|招股说明书/i.test(
        document.title + ' ' + path,
      ) || !!document.querySelector('meta[name="citation_title"],meta[name="citation_doi"]')
    )
  }
  function allowed(element: Element, text: string) {
    if (
      !element.isConnected ||
      element.closest(ignored) ||
      element.namespaceURI !== 'http://www.w3.org/1999/xhtml' ||
      ruleMatch(element, settings.blocked)
    )
      return false
    if (
      element.closest(
        '[class*="password" i],[class*="checkout" i],[class*="payment" i],[class*="verification" i],[class*="credit-card" i], [id*="password" i]',
      )
    )
      return false
    if (
      !/[a-z\u3400-\u9fff]/i.test(text) ||
      text.length > 6000 ||
      sensitive(text) ||
      sensitive(element.closest('p,li,dd,figcaption')?.textContent || '')
    )
      return false
    const area = ruleMatch(element, settings.included)
    const language = element.closest('[lang]')?.getAttribute('lang')?.toLowerCase()
    if (!area && language && !/^(en|zh)(-|$)/.test(language) && !/[\u3400-\u9fff]/.test(text)) return false
    const ui = !!element.closest(chromeSelector)
    if (!area && ui && !settings.profile.interfaceText) return false
    if (!area && !ui && !element.closest(contentSelector) && text.length < 25) return false
    if (!area && text.trim().length < (ui || element.closest('a,em,b,strong,span,p,li') ? 1 : 4)) return false
    return true
  }
  function scan(node: Node) {
    if (!active || !node.isConnected || node === host || map.size >= 14000) return
    function add(text: Text) {
      if (map.has(text)) return
      const source = text.data.trim(),
        parent = text.parentElement
      if (!source || !parent || !allowed(parent, source)) return
      const item: Fragment = { node: text, source, parent }
      map.set(text, item)
      if (!groups.has(parent)) {
        groups.set(parent, new Set())
        preload.observe(parent)
      }
      groups.get(parent)!.add(item)
      if (groups.get(parent)!.size > 1) {
        const rect = parent.getBoundingClientRect()
        if (rect.top < innerHeight * 2 && rect.bottom > -innerHeight) ready.add(item)
      }
    }
    if (node.nodeType === Node.TEXT_NODE) add(node as Text)
    else {
      if (node instanceof Element && node.closest(ignored)) return
      const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT)
      let current: Node | null
      while ((current = walker.nextNode()) && map.size < 14000) add(current as Text)
    }
    if (ready.size) schedule()
  }
  function removeItem(item: Fragment, restore = false) {
    if (item.wrap) {
      visible.unobserve(item.wrap)
      if (restore && item.wrap.isConnected) {
        if (item.wrap.textContent?.trim() !== item.line?.text) item.node.data = item.wrap.textContent || ''
        item.wrap.replaceWith(item.node)
      }
      total = Math.max(0, total - 1)
      markCount = Math.max(0, markCount - (item.line?.marks.length || 0))
    }
    map.delete(item.node)
    ready.delete(item)
    shown.delete(item)
    readLater.delete(item)
    const group = groups.get(item.parent)
    group?.delete(item)
    if (!group?.size) {
      preload.unobserve(item.parent)
      groups.delete(item.parent)
    }
  }
  function display(item: Fragment, line: Line) {
    const node = item.node
    if (
      !node.isConnected ||
      node.data.trim() !== item.source ||
      !allowed(item.parent, item.source) ||
      !active
    )
      return
    const wrap = document.createElement('span')
    wrap.dataset.rwPart = ''
    wrap.style.cssText =
      'display:inline!important;font:inherit!important;color:inherit!important;line-height:inherit!important;letter-spacing:inherit!important;background:transparent!important;padding:0!important;margin:0!important;border:0!important;white-space:inherit!important;'
    if (line.text !== line.source) {
      wrap.dataset.rwChanged = ''
      wrap.style.setProperty('text-decoration', 'underline dotted #81ac97 1px', 'important')
      wrap.style.setProperty('text-underline-offset', '4px', 'important')
    }
    const before = node.data.match(/^\s*/)?.[0] || '',
      after = node.data.match(/\s*$/)?.[0] || ''
    wrap.append(before)
    let position = 0
    for (const mark of line.marks) {
      wrap.append(line.text.slice(position, mark.start))
      const highlight = document.createElement('span')
      highlight.dataset.rwWord = ''
      reasons.set(highlight, mark.why)
      highlight.style.cssText = `font:inherit!important;color:inherit!important;display:inline!important;cursor:help!important;line-height:inherit!important;border-radius:3px!important;box-shadow:inset 0 -0.43em rgba(139,206,92,${mark.power * 0.55})!important;`
      highlight.textContent = line.text.slice(mark.start, mark.end)
      wrap.append(highlight)
      position = mark.end
    }
    wrap.append(line.text.slice(position) + after)
    item.wrap = wrap
    item.line = line
    wrapped.set(wrap, item)
    node.replaceWith(wrap)
    total++
    markCount += line.marks.length
    visible.observe(wrap)
    if (line.notice) lastError = line.notice
  }
  function schedule() {
    clearTimeout(workTimer)
    workTimer = window.setTimeout(() => void work(), 32)
  }
  async function work() {
    if (!syncLocation() || working >= 2) return
    const version = epoch
    protectedPage ||= protectPage()
    const batch = []
    for (const item of ready) {
      if (item.pending || item.wrap) {
        ready.delete(item)
        continue
      }
      if (
        item.node.parentElement !== item.parent ||
        item.node.data.trim() !== item.source ||
        !allowed(item.parent, item.source)
      ) {
        removeItem(item)
        continue
      }
      batch.push(item)
    }
    if (!batch.length) return
    const distance = (item: Fragment) => {
      const box = item.parent.getBoundingClientRect()
      return box.top > innerHeight ? box.top : box.bottom < 0 ? innerHeight - box.bottom : 0
    }
    batch.sort((first, second) => distance(first) - distance(second))
    const protect = (item: Fragment) =>
      protectedPage ||
      !!item.parent.closest(safetySelector) ||
      (item.parent.closest('a,button') !== null && item.source.length < 4)
    const locked = protect(batch[0])
    const chosen = batch
      .filter((item) => protect(item) === locked)
      .slice(0, settings.profile.remotePages ? 5 : 18)
    const startedAt = Date.now()
    for (const item of chosen) {
      ready.delete(item)
      item.pending = true
    }
    working++
    paint()
    if (ready.size) schedule()
    try {
      const lines = await request<Line[]>('lines', {
        lines: chosen.map((item) => item.source),
        protected: locked,
      })
      if (version !== epoch || !syncLocation()) return
      for (const [index, item] of chosen.entries()) {
        if (map.get(item.node) !== item) continue
        const rect = item.parent.getBoundingClientRect()
        const inView = rect.bottom > 0 && rect.top < innerHeight
        const line = lines[index]
        if (
          (item.reading || (settings.profile.remotePages && inView && Date.now() - startedAt > 3500)) &&
          line.source !== line.text
        ) {
          line.text = line.source
          line.marks = []
          line.reason = '为保持阅读位置，暂留原文'
        }
        display(item, line)
      }
      if (!autoStarted && settings.profile.voice.autoRead && total) {
        autoStarted = true
        void readPage()
      }
    } catch (error) {
      if (version === epoch) lastError = speakableError(error)
    } finally {
      if (version === epoch) {
        working--
        paint()
        if (ready.size) schedule()
      }
    }
  }
  function reschedule() {
    for (const item of map.values()) {
      if (!item.wrap || item.seen || shown.has(item) || item.reading) continue
      const rect = item.wrap.getBoundingClientRect()
      if (rect.top < innerHeight || rect.top > innerHeight * 2.5) continue
      visible.unobserve(item.wrap)
      item.wrap.replaceWith(item.node)
      item.wrap = undefined
      item.pending = false
      total--
      markCount -= item.line?.marks.length || 0
      ready.add(item)
    }
    schedule()
  }
  async function rate(reason: 'verify' | 'wrong' | 'difficult' | 'easy') {
    try {
      const next = await request<Pick<Profile, 'languageShare' | 'aid'>>('feedback', { reason })
      if (reason === 'verify' || reason === 'wrong') {
        notify('已记录，不影响英语能力判断')
        return
      }
      settings.profile.aid = next.aid
      notify(
        `后续阅读${reason === 'easy' ? '更有挑战' : '更轻松'} · 目标英语占比 ${Math.round(next.languageShare * 100)}% · 提示强度 ${Math.round(next.aid * 100)}%`,
      )
      reschedule()
    } catch (error) {
      fail(error)
    }
  }
  function watchDOM(changes: MutationRecord[]) {
    if (!syncLocation()) return
    for (const change of changes) {
      if (change.target === host) continue
      const parent = change.target instanceof Element ? change.target : change.target.parentElement
      const own = parent?.closest('[data-rw-part]')
      if (own) {
        const item = wrapped.get(own)
        if (item && own.textContent?.trim() !== item.line?.text) {
          removeItem(item, true)
          pendingScans.add(item.parent)
        }
        continue
      }
      if (change.type === 'characterData') {
        const existing = map.get(change.target as Text)
        if (existing) removeItem(existing)
        pendingScans.add(change.target)
      } else
        for (const node of change.addedNodes)
          if (
            node !== host &&
            !(node instanceof Element && node.hasAttribute('data-rw-part')) &&
            !map.has(node as Text)
          )
            pendingScans.add(node)
    }
    if (
      !pendingScans.size &&
      !changes.some((change) => Array.from(change.removedNodes).some((node) => node instanceof Element))
    )
      return
    clearTimeout(scanTimer)
    scanTimer = window.setTimeout(() => {
      for (const item of map.values()) if (!(item.wrap || item.node).isConnected) removeItem(item)
      for (const node of pendingScans) scan(node)
      pendingScans.clear()
      paint()
    }, 130)
  }
  function observe() {
    preload = new IntersectionObserver(
      (events) => {
        for (const event of events)
          if (event.isIntersecting)
            for (const item of groups.get(event.target) || [])
              if (!item.wrap && !item.pending) ready.add(item)
        if (ready.size) schedule()
      },
      { rootMargin: '55% 0px 105% 0px' },
    )
    visible = new IntersectionObserver(
      (events) => {
        for (const event of events) {
          const item = wrapped.get(event.target)
          if (!item) continue
          if (event.isIntersecting) {
            shown.add(item)
            if (!item.seen) readLater.add(item)
          } else {
            shown.delete(item)
            readLater.delete(item)
          }
        }
      },
      { threshold: 0 },
    )
    mutation = new MutationObserver(watchDOM)
    mutation.observe(document.body, { childList: true, characterData: true, subtree: true })
    scan(document.body)
  }
  function heartbeat() {
    if (!syncLocation()) return
    if (document.visibilityState !== 'visible' || Date.now() - lastInput > 75000 || !shown.size) return
    readingSeconds++
    let english = 0,
      words = 0,
      sample = ''
    for (const item of readLater) {
      if (item.seen || !item.line) continue
      const rect = item.wrap!.getBoundingClientRect()
      if (rect.bottom < 0 || rect.top > innerHeight) continue
      const count = counts(item.line.text)
      english += count.english
      words += count.words
      sample += item.line.text.slice(0, 100)
      item.seen = true
    }
    readLater.clear()
    if ((words || readingSeconds % 15 === 0) && !settings.profile.privateMode) {
      void request('exposure', {
        info: { words, english, seconds: readingSeconds, domain: domainOf(sample) },
      }).catch(() => {})
      readingSeconds = 0
    }
  }
  function pointAt(event: MouseEvent): Point | undefined {
    const api = document as Document & {
      caretPositionFromPoint?: (left: number, top: number) => { offsetNode: Node; offset: number } | null
      caretRangeFromPoint?: (left: number, top: number) => Range | null
    }
    const pos = api.caretPositionFromPoint?.(event.clientX, event.clientY)
    const range = !pos ? api.caretRangeFromPoint?.(event.clientX, event.clientY) : null
    const node = pos?.offsetNode || range?.startContainer
    if (node?.nodeType !== Node.TEXT_NODE || !node.parentElement) return
    return { element: node.parentElement, node, offset: pos?.offset ?? range?.startOffset ?? 0 }
  }
  function hit(event: MouseEvent) {
    const target = event.target as Element
    const wrapper = target.closest?.('[data-rw-part]')
    const item = wrapper && wrapped.get(wrapper)
    if (!item?.line) return
    const mark = target.closest<HTMLElement>('[data-rw-word]')
    let term = mark?.textContent || '',
      box = target.getBoundingClientRect()
    const point = pointAt(event)
    let cursor = 0
    if (point && wrapper?.contains(point.node)) {
      const range = document.createRange()
      range.selectNodeContents(wrapper)
      range.setEnd(point.node, point.offset)
      cursor = range.toString().trimStart().length
      if (!term) {
        const match = Array.from(
          (point.node.textContent || '').matchAll(/[A-Za-z]+(?:[’'-][a-zA-Z]+)*/g),
        ).find((token) => token.index! <= point.offset && point.offset <= token.index! + token[0].length)
        if (match) {
          range.setStart(point.node, match.index!)
          range.setEnd(point.node, match.index! + match[0].length)
          const rect = range.getBoundingClientRect()
          if (
            event.clientX >= rect.left - 1 &&
            event.clientX <= rect.right + 1 &&
            event.clientY >= rect.top - 4 &&
            event.clientY <= rect.bottom + 4
          ) {
            term = match[0]
            box = rect
          }
        }
      }
    }
    const changed = item.line.source !== item.line.text
    if (!term && !changed) return
    if (!term) box = new DOMRect(event.clientX, event.clientY, 2, 16)
    const parts = sentences(item.line.text),
      sources = sentences(item.source)
    let length = 0,
      index = parts.findIndex((part) => {
        length += part.length
        return cursor <= length
      })
    if (index < 0) index = 0
    const text = parts[index]?.trim() || item.line.text
    const original = changed
      ? sources.length === parts.length
        ? sources[index].trim()
        : item.source
      : undefined
    return {
      item,
      term,
      box,
      context: { text, original, site: location.hostname },
      source: item.source,
      why: mark ? reasons.get(mark) : undefined,
      expanded: false,
    } as Bubble
  }
  async function show(candidate: Bubble, expanded = false) {
    const ticket = ++serial
    bubble = { ...candidate, expanded }
    selection = undefined
    menu = false
    challenge = undefined
    paint()
    if (!candidate.term) return
    try {
      const entry = await request<Entry>('lookup', { word: candidate.term, text: candidate.context.text })
      if (ticket !== serial || !bubble || !active) return
      bubble.entry = entry
      paint()
      if (expanded && !settings.profile.privateMode) {
        void request('card', { action: 'lookup', entry, context: candidate.context }).catch(fail)
        void request('focus', { focus: { entry, context: candidate.context } }).catch(() => {})
      }
      if (settings.profile.voice.hover || (expanded && settings.profile.voice.lookup)) say(candidate.term)
    } catch (error) {
      fail(error)
    }
  }
  function move(event: MouseEvent) {
    if (!event.isTrusted) return
    lastInput = Date.now()
    if (event.target === host) {
      clickGuard()
      clearTimeout(hoverTimer)
      return
    }
    if (mode) {
      const element = event.target as Element
      const candidate = element.closest('[data-rw-part]')?.parentElement || element
      if (candidate !== selected) {
        selected = candidate
        paint()
      }
      return
    }
    if (bubble?.expanded || selection || event.buttons || menu || challenge) return
    const result = hit(event)
    if (!result) {
      clearTimeout(hoverTimer)
      lastKey = ''
      if (bubble && !hideTimer) delayedClose()
      return
    }
    clickGuard()
    hideTimer = 0
    const key = result.context.text + '|' + result.term + '|' + Math.round(result.box.top / 24)
    if (lastKey === key) return
    lastKey = key
    clearTimeout(hoverTimer)
    hoverTimer = window.setTimeout(() => void show(result), 340)
  }
  function selector(element: Element) {
    const path = []
    let part: Element | null = element
    while (part && part !== document.body && path.length < 7) {
      if (part.id && /^[\w-]{1,50}$/.test(part.id) && !/[0-9]{5,}/.test(part.id)) {
        path.unshift('#' + CSS.escape(part.id))
        break
      }
      const siblings: Element[] = Array.from(part.parentElement?.children || []).filter(
        (child) => child.tagName === part!.tagName,
      )
      path.unshift(part.localName + `:nth-of-type(${siblings.indexOf(part) + 1})`)
      part = part.parentElement
    }
    return path.join(' > ')
  }
  async function chooseArea(element: Element) {
    const key = selector(element)
    if (
      !key ||
      element.closest(ignored) ||
      element === document.documentElement ||
      element === document.body
    ) {
      notify('请选择一块非敏感的网页内容')
      return
    }
    try {
      const update = await request('area', { mode, selector: key })
      Object.assign(settings, update)
      if (mode === 'exclude') {
        for (const item of map.values()) if (element.contains(item.parent)) removeItem(item, true)
      } else scan(element)
      mode = ''
      selected = undefined
      notify('已记住此网站的区域偏好')
    } catch (error) {
      fail(error)
    }
  }
  function click(event: MouseEvent) {
    if (!event.isTrusted || event.target === host || !syncLocation()) return
    lastInput = Date.now()
    if (mode) {
      event.preventDefault()
      event.stopImmediatePropagation()
      const target = event.target as Element
      void chooseArea(target.closest('[data-rw-part]')?.parentElement || target)
      return
    }
    if (getSelection()?.toString().trim()) return
    menu = false
    challenge = undefined
    const element = event.target as Element
    if (element.closest('a,button,label,[role="button"],[onclick],input,select,textarea')) {
      close()
      return
    }
    const result = hit(event)
    if (result?.term) {
      clearTimeout(hoverTimer)
      void show(result, true)
    } else close()
  }
  function selectText(event: MouseEvent) {
    if (!event.isTrusted || mode || event.target === host || !syncLocation()) return
    const range = getSelection()
    const text = range?.toString().trim()
    if (!range || !text || !range.rangeCount || text.length > 2600 || sensitive(text)) return
    const container = range.getRangeAt(0).commonAncestorContainer
    const parent = container instanceof Element ? container : container.parentElement
    if (
      !parent ||
      parent.closest(ignored.replace(',[data-rw-part]', '')) ||
      ruleMatch(parent, settings.blocked)
    )
      return
    const fragment = range.getRangeAt(0).cloneContents()
    if (fragment.querySelector(ignored.replace(',[data-rw-part]', ''))) return
    const item = wrapped.get(parent.closest('[data-rw-part]') || parent)
    close()
    const context = {
      text: item?.line?.text || text,
      original: item?.line && item.line.text !== item.source ? item.source : undefined,
      site: location.hostname,
    }
    const box = range.getRangeAt(0).getBoundingClientRect()
    if (/^[a-zA-Z'’ -]+$/.test(text) && text.split(/\s+/).length <= 4)
      void show({ item, context, term: text, box, expanded: true }, true)
    else {
      selection = bubble = { item, context: { ...context, text }, selection: text, box, expanded: true }
      paint()
      if (settings.profile.voice.lookup) say(text)
    }
  }
  function say(text: string) {
    if (reading) clearSpeak()
    void speaker.play(
      [text],
      settings.profile.voice,
      settings.profile.level,
      () => {},
      (error) => {
        if (error) notify(error)
        paint()
      },
    )
    paint()
  }
  function clearSpeak() {
    if (reading?.wrap) reading.wrap.style.removeProperty('outline')
    if (reading) reading.reading = false
    reading = undefined
    paint()
  }
  async function readPage() {
    if (speaker.playing) {
      speaker.stop()
      clearSpeak()
      return
    }
    const items = collect().filter((item) => (item.wrap || item.parent).getBoundingClientRect().bottom >= 0)
    if (!items.length) {
      notify('没有检测到正文')
      return
    }
    await speaker.play(
      items.map((item) => item.line?.text || item.source),
      settings.profile.voice,
      settings.profile.level,
      (index) => {
        clearSpeak()
        reading = items[index]
        reading.reading = true
        const target = reading.wrap || reading.parent
        if (reading.wrap) reading.wrap.style.setProperty('outline', '2px solid #86b957', 'important')
        if (target.getBoundingClientRect().bottom > innerHeight - 70)
          target.scrollIntoView({ block: 'center', behavior: 'smooth' })
        paint()
      },
      (error) => {
        clearSpeak()
        if (error) notify(error)
      },
      true,
    )
    paint()
  }
  function lessonItems() {
    const all = collect().filter(
      (item) => !item.parent.closest(chromeSelector) && allowed(item.parent, item.source),
    )
    const article = all.filter((item) => item.parent.closest('article,main,[role="main"]'))
    const blocks = new Map<Element, { source: string; parent: Element; locked: boolean }>()
    for (const item of article.length > 2 ? article : all) {
      const parent =
        item.parent.closest('p,li,dd,dt,h1,h2,h3,h4,h5,h6,figcaption,blockquote,section>div,article>div') ||
        item.parent
      if (!parent.getClientRects().length) continue
      let block = blocks.get(parent)
      if (!block) {
        block = { source: '', parent, locked: false }
        blocks.set(parent, block)
      }
      const gap = /[\w.,!?;:]$/.test(block.source) && /^[\w]/.test(item.source) ? ' ' : ''
      block.source += gap + item.source
      block.locked ||= !!item.parent.closest(safetySelector)
    }
    return Array.from(blocks.values())
      .filter((item) => item.source.length > 3 && !sensitive(item.source))
      .slice(0, 1500)
  }
  function makeLesson(): Lesson {
    const items = lessonItems(),
      paragraphs = items.map((item) => item.source)
    if (!items.length) throw Error('没有发现可阅读的正文')
    pageLesson = 'a:' + hash(location.origin + location.pathname + paragraphs[0])
    return {
      id: pageLesson,
      title: sensitive(document.title) ? '网页精读' : document.title.slice(0, 200),
      site: location.hostname,
      paragraphs,
      position: Math.max(
        0,
        items.findIndex((item) => item.parent.getBoundingClientRect().bottom > 30),
      ),
      notes: {},
      savedAt: 0,
      protected: protectedPage,
      protectedLines: items.flatMap((item, index) => (item.locked ? [index] : [])),
    }
  }
  function openReader() {
    try {
      void request('reader', { lesson: makeLesson() }).catch(fail)
    } catch (error) {
      fail(error)
    }
  }
  function onScroll() {
    lastInput = Date.now()
    clearTimeout(scrollTimer)
    if (!bubble?.expanded) close()
    scrollTimer = window.setTimeout(() => {
      if (pageLesson && !settings.profile.privateMode) {
        const position = lessonItems().findIndex((item) => item.parent.getBoundingClientRect().bottom > 30)
        if (position >= 0) void request('progress', { id: pageLesson, position }).catch(() => {})
      }
      if (readingSeconds || Date.now() - lastActivity > 60000) considerCheck()
    }, 480)
  }
  function considerCheck() {
    if (
      !settings.profile.checks ||
      settings.profile.privateMode ||
      challengeTimer ||
      !active ||
      Date.now() - lastActivity < 60000 ||
      total < 4 ||
      scrollY + innerHeight < document.documentElement.scrollHeight * 0.85
    )
      return
    challengeTimer = window.setTimeout(async () => {
      if (!active || menu || bubble || speaker.playing || document.visibilityState !== 'visible') return
      const card = await request<Card | undefined>('challenge').catch(() => undefined)
      if (active && card) {
        challenge = card
        answered = false
        paint()
      }
    }, 2200)
  }
  function keydown(event: KeyboardEvent) {
    if (event.key === 'Escape') {
      mode = ''
      menu = false
      selected = undefined
      challenge = undefined
      speaker.stop()
      clearSpeak()
      close()
    }
  }
  function start(options: Settings) {
    if (!document.body || document.contentType !== 'text/html') return state()
    settings = options
    scope = options.scope
    if (active) {
      paint()
      return state()
    }
    active = true
    epoch++
    lastInput = lastActivity = Date.now()
    lastURL = pageLocation()
    lastError = ''
    autoStarted = false
    pageLesson = ''
    protectedPage = protectPage()
    document.documentElement.append(host)
    controller = new AbortController()
    const signal = controller.signal
    document.addEventListener('mousemove', move, { capture: true, passive: true, signal })
    document.addEventListener('click', click, { capture: true, signal })
    document.addEventListener('mouseup', selectText, { capture: true, signal })
    document.addEventListener('keydown', keydown, { capture: true, signal })
    window.addEventListener('scroll', onScroll, { passive: true, signal })
    window.addEventListener('resize', close, { signal })
    window.addEventListener(
      'pagehide',
      () => {
        if (scope === 'page') stop()
        else {
          speaker.stop()
          clearSpeak()
        }
      },
      { signal },
    )
    window.addEventListener('hashchange', syncLocation, { signal })
    window.addEventListener('popstate', syncLocation, { signal })
    observe()
    clock = window.setInterval(heartbeat, 1000)
    paint()
    return state()
  }
  function stop() {
    if (!active) return
    active = false
    epoch++
    controller.abort()
    mutation.disconnect()
    preload.disconnect()
    visible.disconnect()
    speaker.stop()
    clearSpeak()
    for (const timer of [
      clock,
      hoverTimer,
      toastTimer,
      hideTimer,
      workTimer,
      scanTimer,
      scrollTimer,
      readTimer,
      challengeTimer,
    ])
      clearTimeout(timer)
    for (const item of map.values()) removeItem(item, true)
    groups.clear()
    ready.clear()
    shown.clear()
    pendingScans.clear()
    readLater.clear()
    working = total = markCount = readingSeconds = challengeTimer = 0
    menu = mini = false
    selection = bubble = challenge = selected = undefined
    mode = toast = lastKey = ''
    serial++
    render(null, root)
    host.remove()
  }
  chrome.runtime.onMessage.addListener((message, sender, reply) => {
    if (sender.id !== chrome.runtime.id || !message.readweave) return
    try {
      switch (message.readweave) {
        case 'start':
          reply(start(message))
          return
        case 'state':
          reply(state())
          return
        case 'stop':
          stop()
          break
        case 'settings': {
          if (!active) break
          const old = settings.profile.interfaceText
          Object.assign(settings, message)
          if (old !== settings.profile.interfaceText) {
            for (const item of map.values()) if (!allowed(item.parent, item.source)) removeItem(item, true)
            scan(document.body)
          }
          if (settings.profile.privateMode) {
            pageLesson = ''
            challenge = undefined
            readingSeconds = 0
            speaker.stop()
            clearSpeak()
            close()
          }
          reschedule()
          paint()
          break
        }
        case 'reader':
        case 'capture': {
          const lesson = makeLesson()
          void request(message.readweave, { lesson }).then(
            () => reply({ ok: true }),
            (error) => reply({ error: speakableError(error) }),
          )
          return true
        }
        case 'include':
        case 'exclude':
          mode = message.readweave
          menu = false
          notify('点击要选择的区域 · Esc 取消')
          break
        case 'read':
          void readPage()
          break
        case 'jump': {
          if (pageLesson === message.id) {
            const item = lessonItems()[message.position]
            if (item) item.parent.scrollIntoView({ block: 'center' })
          }
          break
        }
        default:
          return
      }
      reply({ ok: true })
    } catch (error) {
      reply({ error: speakableError(error) })
    }
  })

  function BubbleCard({ value }: { value: Bubble }) {
    const [more, setMore] = useState(false),
      [editing, setEditing] = useState(''),
      [answer, setAnswer] = useState(''),
      [busy, setBusy] = useState(false)
    const { entry, context, item, selection: passage, box, term } = value
    const expanded = value.expanded || more
    const above = box.bottom > innerHeight * 0.58
    const style = {
      left: Math.max(10, Math.min(box.left - 32, innerWidth - 376)),
      ...(above
        ? { bottom: Math.max(10, innerHeight - box.top + 9), maxHeight: Math.max(135, box.top - 25) }
        : { top: Math.max(10, box.bottom + 9), maxHeight: Math.max(135, innerHeight - box.bottom - 24) }),
    }
    const support = entry ? entry.known - settings.profile.aid * 0.35 : 0
    const update = async (action: string, fields: Record<string, unknown> = {}) => {
      try {
        const result = await request<Card>('card', { entry, action, context, ...fields })
        if (entry) {
          entry.saved = result.saved
          entry.pinned = result.pinned
          entry.meaning = result.meaning
          paint()
        }
        notify(
          action === 'pin'
            ? '已标为掌握，后续不再主动提示'
            : action === 'grade'
              ? `已安排 ${Math.max(1, Math.round(result.interval * 1440))} 分钟后复习`
              : '已更新个人学习记录',
        )
        reschedule()
        return true
      } catch (error) {
        fail(error)
        return false
      }
    }
    const launch = () => {
      if (settings.profile.privateMode) {
        notify('隐私模式下选区不会传到侧栏，可直接查词和朗读')
        return
      }
      void request('focus', { open: true, focus: { entry, context, selection: passage } }).catch(fail)
    }
    const explain = async () => {
      setBusy(true)
      try {
        const result = await request('explain', {
          text: `选中：${passage || term || context.text}\n上下文：${context.text}`,
        })
        setAnswer(result.text)
      } catch (error) {
        setAnswer(speakableError(error))
      } finally {
        setBusy(false)
      }
    }
    const saveEdit = async (event: SubmitEvent) => {
      event.preventDefault()
      const form = event.currentTarget as HTMLFormElement
      const replacement = String(new FormData(form).get('replacement') || '').trim()
      if (editing === 'word' && entry) {
        if (!replacement) {
          notify('请先填写释义')
          return
        }
        if (!(await update('edit', { meaning: replacement }))) return
      } else if (item) {
        try {
          await request('correct', { source: item.source, replacement })
          notify('已记住，下次在此网站读到相同原文时生效')
        } catch (error) {
          fail(error)
          return
        }
      }
      setEditing('')
    }
    return (
      <div class="panel bubble" style={style} onMouseEnter={clickGuard} onMouseLeave={delayedClose}>
        <div class="spread">
          <div class="line">
            {term ? <h3>{term}</h3> : <b>{passage ? '选区精读' : '原文对照'}</b>}
            <button title="朗读" onClick={() => say(term || context.text)}>
              <Volume2 size={16} />
            </button>
          </div>
          <button title="关闭" onClick={close}>
            <X size={15} />
          </button>
        </div>
        {entry && (
          <>
            <div class="line">
              {entry.phonetic && <small>/{entry.phonetic}/</small>}
              {entry.lemma !== normalize(entry.word) && <small>原形 {entry.lemma}</small>}
              {value.why && <span class="chip">{value.why}</span>}
              {entry.sense && <span class="chip">{entry.sense}</span>}
            </div>
            <p class="gloss">
              {!expanded && support > 0.36 && entry.english
                ? entry.hint
                : entry.meaning
                    .split('\n')
                    .slice(0, expanded ? 6 : 2)
                    .join('\n') || '离线词库未收录此义，可手动补充或使用远程解析。'}
            </p>
            {expanded && entry.english && <p class="muted">{entry.english}</p>}
            {expanded && (
              <div class="tab">
                {entry.collocations && <p>{entry.collocations}</p>}
                {entry.roots && <p>{entry.roots}</p>}
                {entry.example && <p>{entry.example}</p>}
                <small>
                  {entry.origin}
                  {entry.rank ? ` · 词频 #${entry.rank}` : ''} {entry.tags.toUpperCase()}
                </small>
              </div>
            )}
          </>
        )}
        {term && !entry && <small>查询离线词典…</small>}
        {passage && <p class="gloss">{passage.slice(0, 500)}</p>}
        {context.original && (
          <div class="original">
            <small>原句 · {item?.line?.reason}</small>
            <p>
              {changes(context.text, context.original).map((part) =>
                part.changed ? <mark>{part.text}</mark> : part.text,
              )}
            </p>
            {expanded && (
              <>
                <small>当前表达</small>
                <p>
                  {changes(context.original, context.text).map((part) =>
                    part.changed ? <mark>{part.text}</mark> : part.text,
                  )}
                </p>
              </>
            )}
          </div>
        )}
        {!term && !passage && !context.original && <p class="muted">高准确性内容 · 保留原文</p>}
        {context.original && (
          <div class="line compact">
            <button onClick={() => void rate('verify')}>核对原文</button>
            <button onClick={() => void rate('difficult')}>没看懂</button>
            <button onClick={() => void rate('wrong')}>改写有误</button>
            <button onClick={() => setEditing('sentence')}>纠正</button>
          </div>
        )}
        {editing && (
          <form onSubmit={saveEdit} class="rule">
            <small>
              {editing === 'word'
                ? '自定义释义'
                : '纠正整段改写 · 留空则保留原文。仅对本站相同原文生效，网页可见，请勿填写私人信息。'}
            </small>
            <textarea
              name="replacement"
              defaultValue={editing === 'word' ? entry?.meaning : item?.line?.text}
            />
            <div class="line">
              <button type="submit" class="primary">
                记住
              </button>
              <button type="button" onClick={() => setEditing('')}>
                取消
              </button>
            </div>
          </form>
        )}
        {expanded && entry && (
          <div class="line compact rule">
            <button onClick={() => update('pin', { pin: 'known' })}>已掌握</button>
            <button onClick={() => update('grade', { grade: 1, skill: 'read' })}>模糊</button>
            <button onClick={() => update('grade', { grade: 0, skill: 'read' })}>不认识</button>
            <button onClick={() => setEditing('word')}>改释义</button>
          </div>
        )}
        {answer && <p class="rule tab">{answer}</p>}
        <div class="spread rule compact">
          <div class="line">
            {entry && (
              <button onClick={() => update('save')}>
                {entry.saved ? <Check size={14} /> : <Plus size={14} />}
                {entry.saved ? '已收藏' : '收藏'}
              </button>
            )}
            {!expanded && entry ? (
              <button
                onClick={() => {
                  setMore(true)
                  void show(value, true)
                }}
              >
                完整释义
                <ChevronDown size={13} />
              </button>
            ) : (
              <button disabled={busy} onClick={explain}>
                {busy ? '解析中…' : 'AI 解析'}
              </button>
            )}
          </div>
          <button class="primary" onClick={launch}>
            深入学习
            <ArrowUpRight size={13} />
          </button>
        </div>
      </div>
    )
  }
  function Overlay() {
    const rect = selected?.getBoundingClientRect()
    return (
      <>
        {mode && rect && (
          <div
            class="pick"
            style={{ left: rect.left, top: rect.top, width: rect.width, height: rect.height }}
          />
        )}
        {bubble && <BubbleCard key={bubble.term + '|' + bubble.context.text} value={bubble} />}
        {toast && (
          <div class="toast" role="status">
            {toast}
          </div>
        )}
        {challenge && !bubble && (
          <div class="panel challenge">
            <div class="spread">
              <small>顺手复习 · 可跳过</small>
              <button
                onClick={() => {
                  challenge = undefined
                  paint()
                }}
              >
                <X size={14} />
              </button>
            </div>
            <h3>{challenge.word}</h3>
            {answered ? (
              <>
                <p>{challenge.meaning}</p>
                <div class="line">
                  {['忘了', '模糊', '记得'].map((label, index) => (
                    <button
                      onClick={() => {
                        void request('card', {
                          id: challenge?.id,
                          action: 'grade',
                          grade: index,
                          skill: 'recall',
                        }).catch(fail)
                        challenge = undefined
                        paint()
                      }}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </>
            ) : (
              <button
                onClick={() => {
                  answered = true
                  paint()
                }}
              >
                想一下，再看答案
              </button>
            )}
          </div>
        )}
        {menu && (
          <div class="panel menu">
            <small>
              {lastError ||
                `${settings.profile.remotePages ? '远程辅助' : '本地词典'} · ${total} 段 · ${markCount} 处提示`}
            </small>
            <button
              onClick={() => {
                menu = false
                openReader()
                paint()
              }}
            >
              <BookOpen size={16} />
              沉浸阅读器
            </button>
            <button
              onClick={() => {
                mode = 'include'
                menu = false
                notify('点击要加入的区域 · Esc 取消')
              }}
            >
              <MousePointer2 size={16} />
              加入阅读区域
            </button>
            <button
              onClick={() => {
                mode = 'exclude'
                menu = false
                notify('点击不再处理的区域 · Esc 取消')
              }}
            >
              <EyeOff size={16} />
              排除此区域
            </button>
            <button
              onClick={() => {
                menu = false
                void rate('easy')
              }}
            >
              读起来太简单
            </button>
            <button
              onClick={() => {
                menu = false
                void rate('difficult')
              }}
            >
              有点难，减少挑战
            </button>
            <button onClick={() => void request('open', { route: 'settings' }).catch(fail)}>
              <Settings2 size={16} />
              阅读偏好
            </button>
            <button
              onClick={() => {
                menu = false
                mini = true
                paint()
              }}
            >
              <Minimize2 size={16} />
              收起工具栏
            </button>
            <button onClick={() => void request('stopHere').catch(fail)}>
              <Power size={16} />
              关闭并还原原文
            </button>
          </div>
        )}
        <div class={'panel dock' + (mini ? ' mini' : '')}>
          <button
            class="logo"
            title={mini ? '展开织读' : '打开学习中心'}
            onClick={() => {
              if (mini) {
                mini = false
                paint()
              } else void request('open', { route: 'home' }).catch(fail)
            }}
          >
            {mini ? (
              <BookOpen size={18} />
            ) : (
              <>
                <span class="dot" />
                织读
              </>
            )}
          </button>
          {!mini && (
            <>
              <span class="label">
                {settings.profile.privateMode ? '隐私模式' : working ? '处理中' : `${markCount} 处提示`}
              </span>
              <span class="sep" />
              <button title="沉浸阅读器" onClick={openReader}>
                <BookOpen size={17} />
              </button>
              <button title={speaker.playing ? '停止朗读' : '从这里朗读'} onClick={() => void readPage()}>
                {speaker.playing ? <Pause size={17} /> : <Volume2 size={17} />}
              </button>
              <button
                title="更多选项"
                onClick={() => {
                  menu = !menu
                  challenge = undefined
                  close()
                }}
              >
                <MoreHorizontal size={18} />
              </button>
            </>
          )}
        </div>
      </>
    )
  }
}
