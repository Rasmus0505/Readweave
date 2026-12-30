import { render } from 'preact'
import { useEffect, useState } from 'preact/hooks'
import {
  BookOpen,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  EyeOff,
  Languages,
  Minimize2,
  MoreHorizontal,
  MousePointer2,
  Pause,
  Power,
  Settings2,
  Volume2,
  X,
} from 'lucide-preact'
import styles from './overlay.css'
import { request, speakableError, stream } from './bridge.ts'
import {
  changes,
  counts,
  domainOf,
  exams,
  hash,
  letters,
  modes,
  nextMode,
  normalize,
  sensitive,
  sentences,
  span,
  wordPattern,
  type Card,
  type Context,
  type Entry,
  type Lesson,
  type Line,
  type Mode,
  type Profile,
  type Scope,
} from './model.ts'
import { webDictionaries } from './dictionaries.ts'
import { createForeign, type Answer, type Block } from './foreign.ts'
import { pageTongue, tongueName, tongueOf, type Shape } from './tongue.ts'
import { captionSelector, createCaptions, type Caption } from './captions.ts'
import { createPairing, otherLanguage, pairMark, type Language } from './pair.ts'
import { privateAddress } from './privacy.ts'
import { Speaker } from './speech.ts'

type Settings = {
  profile: Profile & { plan?: string; foreignShape?: Shape; wholeShape?: Shape; wholeBlur?: boolean }
  local?: boolean
  blocked: string[]
  included: string[]
  scope: Scope
  /** This site is switched off. Only the switch is shown. */
  muted?: boolean
}
type Fragment = {
  node: Text
  parent: Element
  source: string
  wrap?: HTMLSpanElement
  ranges?: Range[]
  /** The stretches that were rewritten, painted so they can be seen. */
  spots?: Range[]
  /** The parts of the spots that are painted, which leaves out marked words. */
  paint?: Range[]
  line?: Line
  originalOnly?: boolean
  firstVisible?: number
  pending?: boolean
  seen?: boolean
  reading?: boolean
  kept?: boolean
  /** Short text in a button, menu or table. */
  label?: boolean
  /** Space is limited here, so the change is measured and taken back if it does not fit. */
  tight?: boolean
  better?: 'wanted' | 'asked' | 'done'
  /** Neighbouring text of the same sentence, from before anything changed. */
  around: [string, string]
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
  /** The Chinese this English stretch replaced. */
  chinese?: string
  /** A sentence from a page in another language: that language, and the sentence in Chinese if it is known. */
  third?: { tongue: string; chinese: string; english: string }
  /** A word due for review whose letters are covered until the reader has tried to recall it. */
  quiz?: HTMLElement
}
const phrase = new RegExp(`^[${letters}'’ -]+$`)
type Draft = {
  text: string
  source: string
  to: Language
  start: number
  end: number
  range?: Range
  error?: string
}
type Point = { element: Element; offset: number; node: Node }
const injected = globalThis as typeof globalThis & { __readweaveInstalled?: boolean }
if (!injected.__readweaveInstalled && document.documentElement instanceof HTMLElement) {
  injected.__readweaveInstalled = true
  install()
}

function install() {
  const ignored = [
    'script,style,noscript,template,svg,math,canvas,iframe,video,audio,pre,code,kbd,samp,textarea,input,select,option',
    '[contenteditable]:not([contenteditable="false"]),[role="textbox"],[role="combobox"]',
    '[aria-hidden="true"],[hidden],[inert],[translate="no"],.notranslate,[data-readweave-ignore],[data-rw-part],rw-assistant',
    '[role="status"],[role="timer"],[role="log"],[aria-live]:not([aria-live="off"])',
    '.monaco-editor,.CodeMirror,.katex,.MathJax,[data-private]',
    `[${pairMark}],${captionSelector}`,
  ].join(',')
  const chromeSelector =
    'header,nav,footer,aside,button,label,[role="menu"],[role="navigation"],[role="button"],[role="toolbar"]'
  const controlSelector =
    'button,label,summary,th,legend,nav,[role="button"],[role="tab"],[role="menuitem"],[role="menu"],[role="toolbar"],[role="navigation"]'
  const contentSelector =
    'article,main,[role="main"],p,li,h1,h2,h3,h4,h5,h6,blockquote,figcaption,section,dd,dt,[class*="comment" i],[class*="article" i],[class*="content" i],[class*="post" i]'
  const safetySelector = 'time,address,[data-no-rewrite]'
  const map = new Map<Text, Fragment>()
  const wrapped = new WeakMap<Element, Fragment>()
  const marks = new WeakMap<Element, Line['marks'][number]>()
  const inline =
    'all:unset!important;display:inline!important;unicode-bidi:normal!important;direction:inherit!important;word-break:normal!important;line-break:auto!important;overflow-wrap:break-word!important;text-underline-offset:.24em!important;animation:none!important;transition:none!important;'
  const groups = new Map<Element, Set<Fragment>>()
  const ready = new Set<Fragment>()
  const priority = new Set<Fragment>()
  const completed = new Map<Fragment, Line>()
  /** Better versions of lines that are already on the page. */
  const upgrades = new Map<Fragment, Line>()
  const inRange = new Set<Element>()
  let resets = new WeakMap<Element, number>()
  let unstable = new WeakSet<Element>()
  let unstableSections = new WeakSet<Element>()
  let lastHover: Fragment | undefined
  let hoverLeft = 0,
    hoverTop = 0
  let highlights: Highlight | undefined
  /** Rewritten stretches on light and on dark surfaces, and the ones to point out for a moment. */
  let tints: Record<'light' | 'dark' | 'fresh', Highlight> | undefined
  /** Marked words inside a changed stretch. */
  const lined = new WeakSet<Element>()
  let changedCount = 0,
    sentCount = -1,
    spot: Range | undefined,
    freshTimer = 0,
    welcomeUntil = 0
  let resting: Settings | undefined,
    offered = false,
    pairing = false,
    asksOriginal = false,
    /** Full English was asked for, but nothing here can translate it yet. */
    wholeOff = false
  let field: HTMLElement | undefined, draft: Draft | undefined, caption: Caption | undefined
  let highlightStyle: CSSStyleSheet | HTMLStyleElement | undefined
  const highlightName = 'readweave-' + crypto.getRandomValues(new Uint32Array(2)).join('')
  const readLater = new Set<Fragment>()
  const speaker = new Speaker()
  const host = document.createElement('rw-assistant')
  const shadow = host.attachShadow({ mode: 'closed' })
  let tongue = 'zh'
  /** Which words are already marked on this page, and where. A word is pointed out once, not in every line. */
  const taught = new Map<string, object>()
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
    localPage = false,
    darkPage = false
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
    frame = 0,
    flushTimer = 0,
    scrollTimer = 0,
    clock = 0,
    challengeTimer = 0
  let readingSeconds = 0,
    lastInput = Date.now(),
    autoStarted = false,
    followSpeech = false,
    lastScroll = 0,
    waitingSince = 0,
    dragging = false,
    lastKey = '',
    pageLesson = '',
    lastActivity = 0
  let scrollContainer: Element | undefined
  const pendingScans = new Map<Node, number>()
  const shown = new Set<Fragment>()
  const clickGuard = () => {
    clearTimeout(hideTimer)
    hideTimer = 0
  }
  function state() {
    return {
      active,
      resting: !!resting,
      changed: changedCount + (active ? foreign.placed().length : 0),
      pairing,
      scope,
      status: lastError || (working || completed.size || ready.size || foreign.busy() ? '正在处理' : '就绪'),
      markers: markCount,
      count: total,
      tongue: thirdPage() ? tongue : wholeOff && active && settings.profile.wholeShape ? 'zh' : undefined,
      missing: !active
        ? undefined
        : thirdPage()
          ? foreign.missing(tongue)
          : wholeOff
            ? 'download'
            : undefined,
      busy: active && foreign.busy(),
    }
  }
  function paint() {
    if (!active && !resting) return
    const { theme, dock } = (resting || settings).profile
    root.className = `${theme === 'dark' || (theme !== 'light' && darkPage) ? 'dark' : ''} at-${dock || 'right'}`
    render(resting ? <Resting /> : <Overlay />, root)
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
    lastHover = undefined
    lastKey = ''
    clearTimeout(hoverTimer)
    clickGuard()
    paint()
  }
  function delayedClose() {
    clearTimeout(hideTimer)
    if (!bubble?.expanded && !selection) hideTimer = window.setTimeout(close, 320)
  }
  const thirdPage = () => !['zh', 'en'].includes(tongue)
  /** Chinese text on this page is translated whole instead of being mixed. */
  const whole = () => !!settings.profile.wholeShape && !wholeOff && !pairing && !asksOriginal && !thirdPage()
  /** Which text goes to the whole-sentence translator, and from which language. */
  function sourceTongue(text: string) {
    const third = tongueOf(text, tongue)
    if (third) return pairing || settings.profile.foreignShape ? third : undefined
    return whole() && /[\u3400-\u9fff]/.test(text) ? 'zh' : undefined
  }
  function collect() {
    return [...map.values(), ...(foreign.placed() as unknown as Fragment[])]
      .filter((item) => item.parent.isConnected && (item.wrap?.isConnected || item.node?.isConnected))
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
    const next = askedSettings()
    stop()
    if (scope === 'page') void request('stopHere').catch(() => {})
    else start(next)
    return false
  }
  /** Text here is changed with local engines only. The background applies its own rule on top. */
  function staysHere() {
    return (
      localPage ||
      !!settings.local ||
      privateAddress(location.href, document.title) ||
      // Many sites carry a hidden sign-in dialog on every page. Only a field someone can see counts.
      Array.from(
        document.querySelectorAll(
          'input[type="password"],input[autocomplete^="cc-"],input[autocomplete="one-time-code"]',
        ),
      ).some((field) => field.checkVisibility?.({ visibilityProperty: true, opacityProperty: true }) ?? true)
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
    if (!/[a-z\u3400-\u9fff]/i.test(text) || text.length > 6000 || /[\u3040-\u30ff\uac00-\ud7af]/.test(text))
      return false
    if (tongueOf(text, tongue) || (whole() && /[\u3400-\u9fff]/.test(text))) return false
    const area = ruleMatch(element, settings.included)
    const ui = !!element.closest(chromeSelector)
    if (!area && ui && !settings.profile.interfaceText) return false
    // English pages keep the old rule. Chinese text changes wherever it stands.
    if (
      !area &&
      !ui &&
      !/[\u3400-\u9fff]/.test(text) &&
      !element.closest(contentSelector) &&
      text.length < 25
    )
      return false
    if ((text.match(/[\u3400-\u9fff]/g)?.length || 0) < 2 && !/[a-z]{3}/i.test(text)) return false
    return true
  }
  function protect(item: Fragment) {
    return !!item.parent.closest(safetySelector)
  }
  function keepLayout(item: Fragment) {
    const { parent, source, node } = item
    if (settings.profile.originalOnly || item.originalOnly || unstable.has(parent)) return true
    if (/[\u3400-\u9fff]$/.test(source)) {
      let end: Node = node
      while (!end.nextSibling && end.parentElement?.matches('a,em,span,b,strong,i,small'))
        end = end.parentElement
      const following = end.nextSibling?.textContent?.trimStart().slice(0, 30) || ''
      if (/^[（(]\s*(?:(?:英文|英语|简称|缩写)\s*[：:]?\s*)?[a-z]/i.test(following)) return true
    }
    return false
  }
  function isLabel(item: Fragment) {
    const { source, parent } = item
    if (source.length > 16 || /[，。！？；,!?;]/.test(source) || !/[\u3400-\u9fff]/.test(source)) return false
    return !!parent.closest(controlSelector) || (source.length <= 8 && parent.textContent?.trim() === source)
  }
  function isTight(item: Fragment) {
    if (item.label || item.parent.closest(chromeSelector)) return true
    let box = item.parent
    while (box.parentElement && runs.test(box.tagName) && getComputedStyle(box).display === 'inline')
      box = box.parentElement
    const style = getComputedStyle(box)
    return (
      style.whiteSpace === 'nowrap' ||
      /flex|grid/.test(style.display) ||
      Number.parseInt(style.webkitLineClamp) > 0 ||
      style.textOverflow === 'ellipsis' ||
      (box.textContent || '').trim().length < 40
    )
  }
  const room = (item: Fragment) => {
    let box: Element = item.parent
    while (box.parentElement && /^(?:inline|contents)$/.test(getComputedStyle(box).display))
      box = box.parentElement
    const outer = box.parentElement?.closest('li,td,th,button,nav,ul,header,section,article,div') || box
    const style = getComputedStyle(box)
    return {
      box,
      outer,
      line: Number.parseFloat(style.lineHeight) || Number.parseFloat(style.fontSize) * 1.5,
      height: box.getBoundingClientRect().height,
      right: box.getBoundingClientRect().right,
      spill: box.scrollWidth - box.clientWidth,
      outerSpill: outer.scrollWidth - outer.clientWidth,
      outerHeight: outer.getBoundingClientRect().height,
      // The site already shortens this line with dots, so a longer text only moves the dots.
      dots: [box, outer].some((element) => {
        const { textOverflow, webkitLineClamp } = getComputedStyle(element)
        return textOverflow === 'ellipsis' || Number.parseInt(webkitLineClamp) > 0
      }),
      down: box.scrollHeight - box.clientHeight,
      outerDown: outer.scrollHeight - outer.clientHeight,
    }
  }
  type Room = ReturnType<typeof room>
  /** English runs longer than Chinese. A button must not wrap, spill or push its neighbours around. */
  function fits(before: Room, label: boolean) {
    const { box, outer } = before
    if (!box.isConnected) return true
    const now = box.getBoundingClientRect()
    return !(
      (!before.dots &&
        (box.scrollWidth - box.clientWidth > Math.max(1, before.spill + 1) ||
          outer.scrollWidth - outer.clientWidth > Math.max(1, before.outerSpill + 1) ||
          box.scrollHeight - box.clientHeight > Math.max(6, before.down + 6) ||
          (label && outer.scrollHeight - outer.clientHeight > Math.max(6, before.outerDown + 6)))) ||
      now.right > Math.max(innerWidth, before.right) + 1 ||
      now.height > before.height + (label ? 3 : before.line * 1.2) ||
      // A tall container grows with every paragraph in it, which says nothing about this line.
      (before.outerHeight < 130 &&
        outer.getBoundingClientRect().height > before.outerHeight + (label ? 3 : before.line * 1.2))
    )
  }
  function stillReadable(item: Fragment) {
    return (
      map.get(item.node) === item &&
      (item.wrap || item.node).parentElement === item.parent &&
      allowed(item.parent, item.source)
    )
  }
  const runs = /^(?:A|EM|SPAN|B|STRONG|I|SMALL|U|MARK|FONT|S|DEL|INS|ABBR|CITE|Q|CODE)$/
  function beside(node: Node, forward: boolean): string {
    let current: Node = node,
      text = ''
    for (let steps = 0; steps < 6 && text.trim().length < 10; steps++) {
      let next = forward ? current.nextSibling : current.previousSibling
      while (!next) {
        const parent: Element | null = current.parentElement
        if (!parent || !runs.test(parent.tagName)) return text
        current = parent
        next = forward ? current.nextSibling : current.previousSibling
      }
      current = next
      if (next instanceof Element) {
        if (/^(?:SUP|SUB|SCRIPT|STYLE)$/.test(next.tagName)) continue
        if (next.hasAttribute('data-rw-part')) {
          const piece = wrapped.get(next)?.source || ''
          text = forward ? text + piece : piece + text
          continue
        }
        if (!runs.test(next.tagName)) return text
      } else if (next.nodeType !== Node.TEXT_NODE) continue
      const piece = next.textContent || ''
      text = forward ? text + piece : piece + text
    }
    return forward ? text.trimStart().slice(0, 12) : text.trimEnd().slice(-12)
  }
  function add(text: Text) {
    if (map.has(text) || map.size >= 14000) return
    const source = text.data.trim(),
      parent = text.parentElement
    if (!source || !parent || !allowed(parent, source)) return
    const item: Fragment = { node: text, source, parent, around: [beside(text, false), beside(text, true)] }
    for (let area: Element | null = parent; area; area = area.parentElement) {
      if (unstableSections.has(area)) {
        item.originalOnly = true
        break
      }
    }
    map.set(text, item)
    if (!groups.has(parent)) {
      groups.set(parent, new Set())
      preload.observe(parent)
    }
    groups.get(parent)!.add(item)
    if (inRange.has(parent)) {
      ready.add(item)
      item.firstVisible = performance.now()
      priority.add(item)
    }
    return item
  }
  function scan(node: Node) {
    if (!active || !node.isConnected || node === host || map.size >= 14000) return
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
    if (map.get(item.node) !== item) return
    unmark(item)
    if (lastHover === item) {
      clearTimeout(hoverTimer)
      lastHover = undefined
      lastKey = ''
    }
    if (item.wrap) {
      const wrap = item.wrap
      visible.unobserve(wrap)
      wrapped.delete(wrap)
      if (restore && wrap.isConnected) {
        if (
          !item.node.isConnected &&
          item.node.data.trim() === item.source &&
          wrap.textContent?.trim() === item.line?.text &&
          Array.from(wrap.children).every((child) => marks.has(child) && !child.children.length)
        ) {
          wrap.replaceWith(item.node)
        } else {
          for (const child of Array.from(wrap.children))
            if (marks.has(child)) child.replaceWith(...child.childNodes)
          wrap.replaceWith(...wrap.childNodes)
        }
      }
    }
    if (item.ranges) for (const range of item.ranges) highlights?.delete(range)
    for (const [id, owner] of taught) if (owner === item) taught.delete(id)
    if (item.line) {
      total = Math.max(0, total - 1)
      markCount = Math.max(0, markCount - (item.line?.marks.length || 0))
    }
    map.delete(item.node)
    ready.delete(item)
    priority.delete(item)
    completed.delete(item)
    upgrades.delete(item)
    shown.delete(item)
    readLater.delete(item)
    const group = groups.get(item.parent)
    group?.delete(item)
    if (!group?.size) {
      preload.unobserve(item.parent)
      visible.unobserve(item.parent)
      inRange.delete(item.parent)
      groups.delete(item.parent)
    }
  }
  function brightness(color: string) {
    const [red = 0, green = 0, blue = 0, alpha = 1] = (color.match(/[\d.]+/g) || []).map(Number)
    return alpha < 0.3 ? undefined : (red * 0.299 + green * 0.587 + blue * 0.114) / 255
  }
  function readTone() {
    for (const element of [document.body, document.documentElement]) {
      const value = brightness(getComputedStyle(element).backgroundColor)
      if (value !== undefined) return value < 0.45
    }
    return (brightness(getComputedStyle(document.body).color) ?? 0) > 0.6
  }
  function onDark(element: Element) {
    // Light text means a dark surface behind it, whatever the page itself looks like.
    return (brightness(getComputedStyle(element).color) ?? 0) > 0.6
  }
  // The word stays in the page for copying and for the site's own scripts. Only its ink is taken away.
  const quizzes = new Set<HTMLElement>()
  let quizCount = 0
  const quizCSS = (dark: boolean) =>
    `${inline}cursor:help!important;color:transparent!important;-webkit-text-fill-color:transparent!important;text-shadow:none!important;border-radius:3px!important;box-shadow:inset 0 -2px ${dark ? '#a5dc4b' : '#7fb52b'}!important;background:${dark ? 'rgba(165,220,75,.24)' : 'rgba(169,227,75,.32)'}!important;`
  function reveal(element: HTMLElement) {
    quizzes.delete(element)
    const mark = marks.get(element)
    if (mark) element.style.cssText = wordCSS(element, mark.power, onDark(element.parentElement || element))
  }
  function markCSS(power: number, dark: boolean) {
    const { markStyle } = settings.profile
    if (markStyle === 'marker') {
      const ink = `rgba(${dark ? '165,220,75' : '169,227,75'},${((dark ? 0.2 : 0.42) + power * (dark ? 0.18 : 0.4)).toFixed(2)})`
      return `background:linear-gradient(transparent 60%,${ink} 60%)!important;-webkit-box-decoration-break:clone!important;box-decoration-break:clone!important;`
    }
    return `text-decoration:underline ${markStyle === 'dot' ? 'dotted' : 'solid'} ${dark ? '#a5dc4b' : '#7fb52b'} 2px!important;text-underline-offset:0.24em!important;`
  }
  const wordCSS = (element: Element, power: number, dark: boolean) => {
    const tint =
      lined.has(element) && settings.profile.changeStyle === 'tint' && settings.profile.markStyle !== 'marker'
    return `${inline}cursor:help!important;${tint ? `background:rgba(${changeInk(dark)})!important;` : ''}${markCSS(power, dark)}`
  }
  const changeInk = (dark: boolean) => (dark ? '116,214,188,.2' : '20,140,112,.1')
  function highlightRule() {
    const { markStyle } = settings.profile
    return `::highlight(${highlightName}) { ${
      markStyle === 'marker'
        ? `background-color: ${darkPage ? 'rgba(165,220,75,.34)' : 'rgba(169,227,75,.5)'}`
        : `text-decoration: underline ${markStyle === 'dot' ? 'dotted' : 'solid'} ${darkPage ? '#a5dc4b' : '#7fb52b'} 2px`
    }; }
${changeRule('-light', false)}
${changeRule('-dark', true)}
${changeRule('-fresh', darkPage, true)}`
  }
  /** Marks worth drawing: running text only, and each word only where the reader meets it first. */
  function worthMarking(list: Line['marks'], parent: Element, owner: object) {
    if (parent.closest(chromeSelector + ',h1,h2,table')) return []
    return list.filter((mark) => {
      const first = taught.get(mark.id)
      if (first && first !== owner && mark.why !== '到期复现') return false
      taught.set(mark.id, owner)
      return true
    })
  }
  function drawMark(mark: Line['marks'][number], text: string, parent: Element) {
    const element = document.createElement('span')
    element.dataset.rwWord = ''
    marks.set(element, mark)
    element.style.cssText = `${inline}cursor:help!important;${markCSS(mark.power, onDark(parent))}`
    element.textContent = text
    return element
  }
  function changeRule(name: string, dark: boolean, fresh = false) {
    const { changeStyle } = settings.profile
    const ink = dark ? '116,214,188' : '20,140,112'
    const tint = fresh ? (dark ? 0.34 : 0.22) : changeStyle === 'tint' ? (dark ? 0.2 : 0.1) : 0
    const line = changeStyle === 'off' && !fresh ? '' : `text-decoration: underline 1px rgba(${ink},.6);`
    return `::highlight(${highlightName}${name}) { ${tint ? `background-color: rgba(${ink},${tint});` : ''} ${line} text-underline-offset: 0.24em; }`
  }
  /** Where the page now reads differently, as positions in the new text. */
  function changedParts(line: Line) {
    if (line.text === line.source) return []
    if (line.pieces) return line.pieces
    const parts: { start: number; end: number }[] = []
    if (/[\u3400-\u9fff]/.test(line.source)) {
      for (const match of line.text.matchAll(/[a-z][^\u3400-\u9fff，。；：！？、（）“”《》]*/gi)) {
        const text = match[0].trimEnd()
        if (!line.source.includes(text)) parts.push({ start: match.index, end: match.index + text.length })
      }
      return parts
    }
    let start = 0
    for (const part of changes(line.source, line.text)) {
      if (part.changed && part.text.trim()) parts.push({ start, end: start + part.text.trimEnd().length })
      start += part.text.length
    }
    return parts
  }
  function markChanges(item: Fragment, line: Line, offset: number) {
    const wrap = item.wrap
    if (!wrap) return
    const parts = changedParts(line)
    if (!parts.length) return
    const nodes: { node: Text; start: number }[] = []
    const walker = document.createTreeWalker(wrap, NodeFilter.SHOW_TEXT)
    let length = 0
    for (let node = walker.nextNode() as Text | null; node; node = walker.nextNode() as Text | null) {
      nodes.push({ node, start: length })
      length += node.data.length
    }
    const at = (position: number, end: boolean) =>
      nodes.findLast(({ start }) => (end ? start < position : start <= position)) || nodes[0]
    const bucket = tints?.[onDark(item.parent) ? 'dark' : 'light']
    item.spots = parts.map((part) => {
      const range = document.createRange()
      const from = at(part.start + offset, false),
        to = at(part.end + offset, true)
      range.setStart(from.node, Math.min(from.node.data.length, part.start + offset - from.start))
      range.setEnd(to.node, Math.min(to.node.data.length, part.end + offset - to.start))
      return range
    })
    // Under a highlight the browser repaints an element's own underline in the text colour. A marked word
    // already has a line, so the change is painted around it.
    item.paint = item.spots.flatMap((spot) => {
      const pieces: Range[] = []
      let rest = spot.cloneRange()
      for (const element of wrap.querySelectorAll<HTMLElement>('[data-rw-word]')) {
        if (!spot.intersectsNode(element)) continue
        lined.add(element)
        if (!quizzes.has(element))
          element.style.cssText = wordCSS(element, marks.get(element)!.power, onDark(item.parent))
        const before = rest.cloneRange()
        before.setEndBefore(element)
        pieces.push(before)
        rest = rest.cloneRange()
        rest.setStartAfter(element)
      }
      return [...pieces, rest].filter((range) => range.toString().trim())
    })
    for (const range of item.paint) bucket?.add(range)
    changedCount += item.spots.length
  }
  function light(ranges: Range[]) {
    if (!tints) return
    for (const range of ranges) tints.fresh.add(range)
    clearTimeout(freshTimer)
    freshTimer = window.setTimeout(() => tints?.fresh.clear(), 1700)
  }
  function unmark(item: Fragment) {
    if (!item.spots) return
    for (const range of [...item.spots, ...(item.paint || [])])
      if (tints) for (const bucket of Object.values(tints)) bucket.delete(range)
    item.paint = undefined
    changedCount = Math.max(0, changedCount - item.spots.length)
    item.spots = undefined
  }
  /** Brings the next or the previous change into view. */
  function jump(step: 1 | -1) {
    const spots = collect().flatMap((item) => item.spots || [])
    if (!spots.length) {
      notify('这一页还没有改动的地方')
      return
    }
    let index = spot ? spots.indexOf(spot) : -1
    if (index < 0) {
      const below = spots.findIndex((range) => range.getBoundingClientRect().top > 60)
      index = step > 0 ? (below < 0 ? 0 : below) : (below < 0 ? spots.length : below) - 1
    } else index += step
    spot = spots[(index + spots.length) % spots.length]
    const box = spot.getBoundingClientRect()
    if (box.top < 60 || box.bottom > innerHeight - 90)
      spot.startContainer.parentElement?.scrollIntoView({ block: 'center', behavior: 'instant' })
    tints?.fresh.clear()
    light([spot])
    paint()
  }
  function tellCount() {
    const count = changedCount + foreign.placed().length
    if (!active || sentCount === count) return
    sentCount = count
    void request('changed', { count }).catch(() => {})
  }
  function restyle() {
    darkPage = readTone()
    for (const item of map.values()) {
      if (!item.wrap) continue
      const dark = onDark(item.parent)
      if (tints) {
        for (const range of item.paint || []) {
          tints[dark ? 'light' : 'dark'].delete(range)
          tints[dark ? 'dark' : 'light'].add(range)
        }
      }
      for (const child of item.wrap.children) {
        const mark = marks.get(child)
        if (mark)
          (child as HTMLElement).style.cssText = quizzes.has(child as HTMLElement)
            ? quizCSS(dark)
            : wordCSS(child, mark.power, dark)
      }
    }
    if (highlightStyle instanceof HTMLStyleElement) highlightStyle.textContent = highlightRule()
    else highlightStyle?.replaceSync(highlightRule())
  }
  function enableHighlights() {
    if (typeof Highlight === 'undefined' || !CSS.highlights) return
    const rule = highlightRule()
    try {
      const registry = new Highlight()
      CSS.highlights.set(highlightName, registry)
      highlights = registry
      tints = { light: new Highlight(), dark: new Highlight(), fresh: new Highlight() }
      tints.fresh.priority = 1
      for (const [name, tint] of Object.entries(tints)) CSS.highlights.set(`${highlightName}-${name}`, tint)
      if (document.adoptedStyleSheets && typeof document.adoptedStyleSheets[Symbol.iterator] === 'function') {
        const style = new CSSStyleSheet()
        style.replaceSync(rule)
        document.adoptedStyleSheets = [...document.adoptedStyleSheets, style]
        highlightStyle = style
      } else {
        const style = document.createElement('style')
        const head = document.head || document.documentElement
        style.textContent = rule
        head.append(style)
        highlightStyle = style
        if (!style.sheet) disableHighlights()
      }
    } catch {
      disableHighlights()
    }
  }
  function disableHighlights() {
    if (highlights && CSS.highlights.get(highlightName) === highlights) CSS.highlights.delete(highlightName)
    for (const name of Object.keys(tints || {})) CSS.highlights.delete(`${highlightName}-${name}`)
    tints = undefined
    if (highlightStyle instanceof HTMLStyleElement) highlightStyle.remove()
    else if (highlightStyle)
      document.adoptedStyleSheets = document.adoptedStyleSheets.filter((style) => style !== highlightStyle)
    highlights = highlightStyle = undefined
  }
  function track(item: Fragment, line: Line) {
    item.line = line
    total++
    markCount += line.marks.length
    visible.observe(item.wrap || item.parent)
    if (line.notice) lastError = line.notice
  }
  function display(item: Fragment, line: Line) {
    const node = item.node
    line = { ...line, marks: item.label ? [] : worthMarking(line.marks, item.parent, item) }
    if (
      !node.isConnected ||
      node.parentElement !== item.parent ||
      node.data.trim() !== item.source ||
      line.source !== item.source ||
      !allowed(item.parent, item.source) ||
      (line.text !== item.source && protect(item)) ||
      !active
    )
      return
    const before = node.data.match(/^\s*/)?.[0] || '',
      after = node.data.match(/\s*$/)?.[0] || ''
    if (item.originalOnly && highlights) {
      item.ranges = line.marks.map((mark) => {
        const range = document.createRange()
        range.setStart(node, before.length + mark.start)
        range.setEnd(node, before.length + mark.end)
        if (settings.profile.originalOnly) highlights!.add(range)
        return range
      })
      track(item, line)
      return
    }
    if (unstable.has(item.parent)) return
    const wrap = document.createElement('span')
    wrap.dataset.rwPart = ''
    wrap.style.cssText = inline
    if (line.text !== line.source) {
      wrap.dataset.rwChanged = ''
      // English among Chinese shows itself. Only a rewritten English sentence needs a hint that it was changed.
      if (!tints && !/[\u3400-\u9fff]/.test(line.source)) {
        wrap.style.setProperty(
          'text-decoration',
          'underline dotted color-mix(in srgb, currentColor 45%, transparent) 1px',
          'important',
        )
        wrap.style.setProperty('text-underline-offset', '0.36em', 'important')
      }
    }
    const joins = (one: string, two: string) => /[\p{L}\p{N}]$/u.test(one) && /^[\p{L}\p{N}]/u.test(two)
    const changedEdge = (end: 'start' | 'end') =>
      end === 'start' ? line.text[0] !== line.source[0] : line.text.at(-1) !== line.source.at(-1)
    const lead = before || (changedEdge('start') && joins(item.around[0], line.text) ? ' ' : '')
    const tail = after || (changedEdge('end') && joins(line.text, item.around[1]) ? ' ' : '')
    wrap.append(lead)
    const dark = line.marks.length > 0 && onDark(item.parent)
    let position = 0
    for (const mark of line.marks) {
      wrap.append(line.text.slice(position, mark.start))
      const highlight = drawMark(mark, line.text.slice(mark.start, mark.end), item.parent)
      if (
        mark.why === '到期复现' &&
        settings.profile.checks &&
        !settings.profile.privateMode &&
        !item.label &&
        quizCount < 2 &&
        line.text.length > 24
      ) {
        quizCount++
        quizzes.add(highlight)
        highlight.style.cssText = quizCSS(dark)
      }
      wrap.append(highlight)
      position = mark.end
    }
    wrap.append(line.text.slice(position) + tail)
    item.wrap = wrap
    wrapped.set(wrap, item)
    node.replaceWith(wrap)
    markChanges(item, line, lead.length)
    track(item, line)
  }
  function schedule() {
    if (workTimer || working >= 2 || !ready.size) return
    workTimer = window.setTimeout(() => {
      workTimer = 0
      void work()
    }, 12)
  }
  function selectionActive() {
    return dragging || getSelection()?.isCollapsed === false
  }
  /** Once someone has scrolled, a paragraph cut off by the top edge keeps its lines. */
  function cutOff(item: Fragment, box: DOMRect) {
    if (!lastScroll || (scrollContainer && !scrollContainer.contains(item.parent))) return false
    const edge = scrollContainer ? scrollContainer.getBoundingClientRect().top : 0
    return box.top < edge - 1 && box.bottom > edge
  }
  /** A paragraph someone selected text in keeps its lines, also after the selection is gone. */
  function keepSelected() {
    const chosen = getSelection()
    if (!chosen || chosen.isCollapsed) return
    for (const item of [...completed.keys(), ...upgrades.keys(), ...ready, ...priority])
      if (chosen.containsNode(item.node, true)) item.kept = true
    for (const item of map.values()) if (!item.line && chosen.containsNode(item.node, true)) item.kept = true
  }
  function requestFlush() {
    if (!completed.size || frame || flushTimer || !active || selectionActive()) return
    const now = performance.now()
    const elapsed = now - waitingSince
    const delay = Math.max(
      lastScroll && elapsed < 450 ? 145 - (now - lastScroll) : 0,
      (priority.size || working) && elapsed < 100 ? 20 : 0,
    )
    if (delay > 0) {
      flushTimer = window.setTimeout(() => {
        flushTimer = 0
        requestFlush()
      }, delay)
      return
    }
    frame = requestAnimationFrame(flush)
  }
  function flush() {
    frame = 0
    if (!syncLocation() || selectionActive()) return
    const now = performance.now()
    const scrolling = lastScroll && now - lastScroll < 135
    if (scrolling && now - waitingSince < 450) {
      requestFlush()
      return
    }
    localPage ||= staysHere()
    const updates = Array.from(completed, ([item, line]) => {
      const box = item.parent.getBoundingClientRect()
      const inView = box.top < innerHeight && box.bottom > 0
      const late = inView && !!item.firstVisible && now - item.firstVisible > 6000
      // Above the fold the browser keeps the reader's place only in the page's own scroller.
      const above =
        box.bottom < 0 && (!!scrollContainer?.contains(item.parent) || !CSS.supports('overflow-anchor:auto'))
      if (
        line.source !== line.text &&
        (late ||
          item.reading ||
          item.kept ||
          above ||
          cutOff(item, box) ||
          (scrolling && inView) ||
          keepLayout(item) ||
          protect(item))
      ) {
        item.originalOnly = true
        return { item, line: undefined }
      }
      return { item, line, before: item.tight && line.source !== line.text ? room(item) : undefined }
    })
    completed.clear()
    for (const { item, line } of updates) {
      if (map.get(item.node) !== item) continue
      if (line) display(item, line)
      else {
        item.pending = false
        ready.add(item)
      }
    }
    takeBack(updates)
    for (const { item, line } of updates)
      if (line?.better && item.wrap && !item.better) item.better = 'wanted'
    if (!autoStarted && settings.profile.voice.autoRead && total) {
      autoStarted = true
      void readPage()
    }
    schedule()
    paint()
    void improve()
  }
  /** Measures all changed boxes in one pass, then restores the ones that no longer fit. */
  function takeBack(updates: { item: Fragment; before?: Room }[]) {
    const broken = updates.filter(({ item, before }) => before && item.wrap && !fits(before, !!item.label))
    for (const { item } of broken) {
      const { parent, node } = item
      removeItem(item, true)
      if (node.parentElement !== parent) continue
      const again = add(node)
      if (again) {
        again.originalOnly = true
        again.around = item.around
        again.better = 'done'
      }
    }
  }
  let improving = false
  /** Asks for the better version of what the reader is about to read, nearest first. */
  async function improve() {
    if (improving || !active || document.hidden) return
    const wanted = Array.from(map.values()).filter(
      (item) => item.better === 'wanted' && item.wrap && inRange.has(item.parent),
    )
    if (!wanted.length) return
    const distance = (item: Fragment) => {
      const { top, bottom } = item.parent.getBoundingClientRect()
      return bottom < 0 ? 4000 - bottom : Math.max(0, top)
    }
    const chosen = wanted
      .map((item) => ({ item, far: distance(item) }))
      .sort((first, second) => first.far - second.far)
      .slice(0, settings.profile.remotePages ? 5 : 3)
      .map(({ item }) => item)
    const version = epoch
    improving = true
    for (const item of chosen) item.better = 'asked'
    try {
      const lines = await request<Line[]>('lines', {
        lines: chosen.map((item) => item.source),
        around: chosen.map((item) => item.around),
        stage: 'better',
        local: localPage,
      })
      if (version !== epoch || !syncLocation()) return
      for (const [index, item] of chosen.entries())
        if (map.get(item.node) === item && item.line && lines[index].text !== item.line.text)
          upgrades.set(item, lines[index])
      applyUpgrades()
    } catch {
      // The local version is already on the page.
    } finally {
      improving = false
      if (version === epoch) window.setTimeout(() => void improve(), 30)
    }
  }
  /**
   * Text someone is reading must not change under their eyes. In view, a better version is only shown
   * during the first moments; otherwise it waits until the paragraph is off the screen.
   */
  function applyUpgrades() {
    if (!active || !upgrades.size || selectionActive()) return
    const now = performance.now()
    const moving = lastScroll && now - lastScroll < 135
    const updates: { item: Fragment; line: Line; before?: Room }[] = []
    for (const [item, line] of upgrades) {
      if (map.get(item.node) !== item || !item.wrap) {
        upgrades.delete(item)
        continue
      }
      if (item.kept) {
        upgrades.delete(item)
        continue
      }
      if (item.reading || bubble?.item === item || lastHover === item) continue
      const box = item.parent.getBoundingClientRect()
      const inView = box.top < innerHeight && box.bottom > 0
      if (cutOff(item, box) || (inView && (moving || now - (item.firstVisible || 0) > 4500))) continue
      if (box.bottom <= 0 && scrollContainer?.contains(item.parent)) continue
      updates.push({ item, line })
    }
    for (const update of updates) {
      const { item, line } = update
      upgrades.delete(item)
      const { parent, node, seen, firstVisible, tight, label, around } = item
      removeItem(item, true)
      const fresh = node.parentElement === parent ? add(node) : undefined
      if (!fresh) continue
      Object.assign(fresh, { seen, firstVisible, tight, label, around, better: 'done' })
      ready.delete(fresh)
      priority.delete(fresh)
      if (tight) update.before = room(fresh)
      display(fresh, line)
      update.item = fresh
    }
    takeBack(updates)
    if (updates.length) paint()
  }
  async function work() {
    if (!syncLocation() || working >= 2) return
    const version = epoch
    localPage ||= staysHere()
    const chosen: Fragment[] = []
    let originalOnly = false
    const queue = priority.size ? priority : ready
    for (const item of queue) {
      if (item.pending || item.line || !inRange.has(item.parent)) {
        ready.delete(item)
        priority.delete(item)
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
      const keep = keepLayout(item) || protect(item)
      if (!chosen.length) originalOnly = keep
      if (keep !== originalOnly) continue
      chosen.push(item)
      if (chosen.length >= 20) break
    }
    if (!chosen.length) return schedule()
    for (const item of chosen) {
      ready.delete(item)
      priority.delete(item)
      item.pending = true
      item.originalOnly = originalOnly
      item.label = isLabel(item)
      item.tight = isTight(item)
    }
    working++
    paint()
    if (ready.size) schedule()
    try {
      const lines = await request<Line[]>('lines', {
        lines: chosen.map((item) => item.source),
        labels: chosen.flatMap((item, index) => (item.label ? [index] : [])),
        around: chosen.map((item) => item.around),
        local: localPage,
        originalOnly,
      })
      if (version !== epoch || !syncLocation()) return
      if (!completed.size) waitingSince = performance.now()
      for (const [index, item] of chosen.entries()) {
        if (map.get(item.node) !== item) continue
        completed.set(item, lines[index])
      }
      keepSelected()
      requestFlush()
    } catch (error) {
      if (version === epoch) {
        lastError = speakableError(error)
        for (const item of chosen) item.pending = false
      }
    } finally {
      if (version === epoch) {
        working--
        paint()
        if (ready.size) schedule()
      }
    }
  }
  async function rate(reason: 'verify' | 'wrong' | 'difficult' | 'easy') {
    try {
      const next = await request<Pick<Profile, 'languageShare' | 'aid'>>('feedback', { reason })
      if (reason === 'verify' || reason === 'wrong') {
        notify('记下了，不影响难度')
        return
      }
      settings.profile.aid = next.aid
      notify(reason === 'easy' ? '后面会难一点，提示也少一些' : '后面会简单一点，提示也多一些')
    } catch (error) {
      fail(error)
    }
  }
  function reuse(parent: Element, replacement: Text, prior: Fragment) {
    if (!prior.line || selectionActive() || unstable.has(parent) || replacement.data.trim() !== prior.source)
      return false
    const refreshed = add(replacement)
    if (!refreshed) return false
    refreshed.around = prior.around
    refreshed.label = prior.label
    refreshed.tight = prior.tight
    refreshed.better = prior.better === 'asked' ? 'done' : prior.better
    if ((keepLayout(refreshed) || protect(refreshed)) && prior.line.text !== prior.source) {
      refreshed.originalOnly = true
      schedule()
      return true
    }
    refreshed.originalOnly = prior.originalOnly || refreshed.originalOnly
    refreshed.seen = prior.seen
    ready.delete(refreshed)
    priority.delete(refreshed)
    display(refreshed, prior.line)
    if (bubble?.item === prior) bubble.item = refreshed
    return true
  }
  function replaceSection(removed: Element, replacement: Element, frequent: boolean) {
    const parts = removed.querySelectorAll('[data-rw-part]')
    if (!parts.length && !unstableSections.has(removed)) return false
    if (unstableSections.has(removed) || parts.length > 120 || frequent) {
      unstableSections.add(replacement)
      return true
    }
    const lines = new Map<string, Fragment>()
    for (const part of parts) {
      const prior = wrapped.get(part)
      if (!prior?.line) continue
      lines.set(prior.source, prior)
      removeItem(prior)
    }
    const walker = document.createTreeWalker(replacement, NodeFilter.SHOW_TEXT)
    const matches: [Text, Fragment][] = []
    let text: Node | null
    while ((text = walker.nextNode())) {
      const source = (text as Text).data.trim()
      if (!source) continue
      const prior = lines.get(source)
      if (prior) matches.push([text as Text, prior])
      else if (text.parentElement) unstable.add(text.parentElement)
    }
    if (!matches.length) unstableSections.add(replacement)
    for (const [node, prior] of matches) if (node.parentElement) reuse(node.parentElement, node, prior)
    return true
  }
  function watchDOM(changes: MutationRecord[]) {
    if (!syncLocation()) return
    const now = performance.now()
    let detached = false
    const refreshedParents = new Set<Element>()
    const additions = new Map<Node, Node[]>()
    if (
      changes.length > 1 &&
      changes.some((change) => change.removedNodes.length && !change.addedNodes.length)
    ) {
      for (const change of changes) {
        if (change.removedNodes.length || !change.addedNodes.length) continue
        const added = additions.get(change.target) || []
        for (const node of change.addedNodes) if (node.parentNode === change.target) added.push(node)
        additions.set(change.target, added)
      }
    }
    for (const change of changes) {
      if (change.target === host) continue
      const parent = change.target instanceof Element ? change.target : change.target.parentElement
      const own = parent?.closest('[data-rw-part]')
      if (own) {
        const item = wrapped.get(own)
        if (item && (own.textContent?.trim() !== item.line?.text || change.type === 'childList')) {
          unstable.add(item.parent)
          removeItem(item, true)
          pendingScans.set(item.parent, now)
        }
        continue
      }
      if (change.type === 'characterData') {
        const existing = map.get(change.target as Text)
        if (existing) {
          if (existing.line) unstable.add(existing.parent)
          removeItem(existing)
        }
        pendingScans.set(change.target, now)
      } else {
        const split =
          !change.addedNodes.length && change.removedNodes.length
            ? additions.get(change.target)?.splice(0, change.removedNodes.length)
            : undefined
        const frequent = parent && now - (resets.get(parent) ?? -Infinity) < 100
        for (const [index, removed] of change.removedNodes.entries()) {
          const prior = removed instanceof Element ? wrapped.get(removed) : map.get(removed as Text)
          if (prior?.wrap && prior.node === removed && prior.wrap.isConnected) continue
          if (removed.isConnected && removed.parentElement === parent) continue
          const replacement = change.addedNodes[index] || split?.[index]
          if (removed instanceof Element && !prior) {
            detached = true
            if (
              parent &&
              !removed.isConnected &&
              replacement instanceof Element &&
              replacement.parentElement === parent
            ) {
              if (replaceSection(removed, replacement, !!frequent)) refreshedParents.add(parent)
            } else if (
              parent &&
              !replacement &&
              !parent.hasChildNodes() &&
              (unstableSections.has(removed) || removed.querySelector('[data-rw-part]'))
            ) {
              unstableSections.add(parent)
            }
          }
          if (!prior || !parent) continue
          removeItem(prior, true)
          if (!prior.line) continue
          if (
            replacement instanceof Text &&
            replacement.parentElement === parent &&
            prior.parent === parent
          ) {
            refreshedParents.add(parent)
            if (!frequent && reuse(parent, replacement, prior)) continue
          }
          if (replacement || !parent.hasChildNodes()) unstable.add(parent)
        }
        for (const node of change.addedNodes)
          if (
            node.isConnected &&
            node !== host &&
            !(node instanceof Element && node.hasAttribute('data-rw-part')) &&
            !map.has(node as Text)
          )
            pendingScans.set(node, now)
      }
    }
    for (const parent of refreshedParents) resets.set(parent, now)
    if (bubble?.item && !bubble.expanded && !map.has(bubble.item.node)) close()
    if (detached) cleanupDetached = true
    if (!scanTimer && (pendingScans.size || detached)) scanTimer = window.setTimeout(scanChanges, 150)
  }
  let cleanupDetached = false
  function scanChanges() {
    scanTimer = 0
    if (!syncLocation()) return
    if (cleanupDetached) {
      cleanupDetached = false
      for (const item of map.values()) if (!(item.wrap || item.node).isConnected) removeItem(item)
    }
    const now = performance.now()
    for (const [node, at] of pendingScans) {
      if (node.isConnected && now - at < 130) continue
      pendingScans.delete(node)
      if (node.isConnected) scan(node)
    }
    if (pendingScans.size) scanTimer = window.setTimeout(scanChanges, 145)
    paint()
  }
  function observe() {
    preload = new IntersectionObserver(
      (events, observer) => {
        if (!active || preload !== observer) return
        for (const event of events) {
          if (!groups.has(event.target)) continue
          if (event.isIntersecting) inRange.add(event.target)
          else inRange.delete(event.target)
          for (const item of groups.get(event.target) || []) {
            if (event.isIntersecting && !item.line && !item.pending) {
              if (event.boundingClientRect.top < innerHeight && event.boundingClientRect.bottom > 0) {
                item.firstVisible ??= event.time
                priority.add(item)
              }
              ready.add(item)
            } else if (!event.isIntersecting) {
              ready.delete(item)
              priority.delete(item)
            }
          }
        }
        if (ready.size) schedule()
      },
      { rootMargin: '55% 0px 105% 0px' },
    )
    visible = new IntersectionObserver(
      (events, observer) => {
        if (!active || visible !== observer) return
        for (const event of events) {
          const single = wrapped.get(event.target)
          for (const item of single ? [single] : groups.get(event.target) || []) {
            if (!item.line || (!single && item.wrap)) continue
            if (event.isIntersecting) {
              shown.add(item)
              if (!item.seen) readLater.add(item)
            } else {
              shown.delete(item)
              readLater.delete(item)
            }
          }
        }
      },
      { threshold: 0 },
    )
    mutation = new MutationObserver(watchDOM)
    mutation.observe(document.body, { childList: true, characterData: true, subtree: true })
    scan(document.body)
  }
  let tally = { words: 0, english: 0, seconds: 0, sample: '' }
  let trail: { text: string; source: string; words: string[] }[] = []
  function report() {
    const { sample, ...info } = tally
    tally = { words: 0, english: 0, seconds: 0, sample: '' }
    if ((!info.words && info.seconds < 5) || settings.profile.privateMode) return
    void request('exposure', {
      info: { ...info, domain: domainOf(sample) },
      trail: trail.splice(0, 4),
      local: localPage,
    }).catch(() => {})
  }
  /** Notes a sentence the reader saw, with the English in it that is worth meeting again. */
  function remember(item: Fragment) {
    const line = item.line
    if (localPage || !settings.profile.dailyDrill || !line || item.label || trail.length >= 4) return
    if (line.text === line.source || !line.marks.length) return
    const parts = sentences(line.text),
      sources = sentences(line.source)
    let end = 0
    for (const [index, part] of parts.entries()) {
      const start = end
      end += part.length
      const words = line.marks
        .filter((mark) => mark.start >= start && mark.end <= end)
        .map((mark) => line.text.slice(mark.start, mark.end))
      if (!words.length || part.length > 220 || part.length < 12) continue
      trail.push({
        text: part.trim(),
        source: (parts.length === sources.length ? sources[index] : line.source).trim(),
        words: words.slice(0, 3),
      })
      break
    }
  }
  /** Pages in another language count as reading too. */
  function noteForeign() {
    for (const block of foreign.placed()) {
      if (block.seen || !block.line) continue
      const { top, bottom } = block.wrap!.getBoundingClientRect()
      if (bottom < 0 || top > innerHeight) continue
      block.seen = true
      const count = counts(block.line.text)
      tally.english += count.english
      tally.words += count.words
      if (tally.sample.length < 2000) tally.sample += block.line.text.slice(0, 100)
      if (localPage || !settings.profile.dailyDrill || block.label || trail.length >= 4) continue
      let start = 0
      for (const part of block.woven!.parts) {
        const words = block.line.marks
          .filter((mark) => mark.start >= start && mark.end <= part.end)
          .map((mark) => block.line!.text.slice(mark.start, mark.end))
        const text = block.line.text.slice(start, part.end).trim()
        start = part.end
        if (!words.length || !part.chinese || text.length < 12 || text.length > 220) continue
        trail.push({ text, source: part.chinese, words: words.slice(0, 3) })
        break
      }
    }
  }
  function heartbeat() {
    if (!syncLocation() || recheckTongue()) return
    tellCount()
    applyUpgrades()
    void improve()
    if (document.visibilityState !== 'visible' || Date.now() - lastInput > 75000) return
    if (!shown.size && !foreign.placed().length) return
    noteForeign()
    readingSeconds++
    tally.seconds++
    for (const item of readLater) {
      if (item.seen || !item.line) continue
      const rect = (item.wrap || item.parent).getBoundingClientRect()
      if (rect.bottom < 0 || rect.top > innerHeight) continue
      const count = counts(item.line.text)
      tally.english += count.english
      tally.words += count.words
      if (tally.sample.length < 2000) tally.sample += item.line.text.slice(0, 100)
      item.seen = true
      remember(item)
    }
    readLater.clear()
    if (tally.seconds >= (tally.words ? 5 : 15)) report()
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
    const point = pointAt(event)
    const pair = target.closest?.(`[${pairMark}]`)
    if (pair) return pairHit(pair, point, event)
    const block = foreign.blockOf(target)
    if (block) return foreignHit(block, point, target, event)
    const item = wrapper ? wrapped.get(wrapper) : point && map.get(point.node as Text)
    if (!item?.line || !stillReadable(item)) return
    const mark = target.closest<HTMLElement>('[data-rw-word]')
    let info = mark ? marks.get(mark) : undefined
    let term = info?.term || mark?.textContent || '',
      box = target.getBoundingClientRect()
    let cursor = 0
    if (point && (wrapper?.contains(point.node) || point.node === item.node)) {
      const range = document.createRange()
      range.selectNodeContents(wrapper || item.node)
      range.setEnd(point.node, point.offset)
      cursor = range.toString().trimStart().length
      if (item.ranges) {
        const index = item.ranges.findIndex(
          (part) =>
            part.startOffset <= point.offset &&
            part.endOffset >= point.offset &&
            Array.from(part.getClientRects()).some(
              (rect) =>
                event.clientX >= rect.left - 1 &&
                event.clientX <= rect.right + 1 &&
                event.clientY >= rect.top - 4 &&
                event.clientY <= rect.bottom + 4,
            ),
        )
        if (index >= 0) {
          info = item.line.marks[index]
          term = info.term || item.ranges[index].toString()
          box = item.ranges[index].getBoundingClientRect()
        }
      }
      if (!term) {
        const match = Array.from((point.node.textContent || '').matchAll(wordPattern)).find(
          (token) => token.index! <= point.offset && point.offset <= token.index! + token[0].length,
        )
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
    const piece = item.line.pieces?.find((part) => part.start <= cursor && cursor <= part.end)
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
      why: info?.why,
      chinese: piece?.source,
      quiz: mark && quizzes.has(mark) ? mark : undefined,
      expanded: false,
    } as Bubble
  }
  function foreignHit(block: Block, point: Point | undefined, target: Element, event: MouseEvent) {
    const spot = point && block.written.find(({ node }) => node === point.node)
    if (!spot || !block.woven) return
    const cursor = spot.start + point.offset
    let index = block.woven.parts.findIndex((part) => cursor <= part.end)
    if (index < 0) index = 0
    const part = block.woven.parts[index],
      sentence = block.sentences[index]
    const text = block.woven.text.slice(index ? block.woven.parts[index - 1].end : 0, part.end).trim()
    const bubble = {
      context: {
        text,
        original: sentence && block.source.slice(sentence.start, sentence.end).trim(),
        site: location.hostname,
      },
      third: { tongue: block.tongue, chinese: part.chinese, english: part.english },
      expanded: false,
    }
    const range = document.createRange()
    const over = (box: DOMRect) =>
      event.clientX >= box.left - 1 &&
      event.clientX <= box.right + 1 &&
      event.clientY >= box.top - 4 &&
      event.clientY <= box.bottom + 4
    const mark = target.closest<HTMLElement>('[data-rw-word]')
    const info = mark && marks.get(mark)
    if (info)
      return {
        ...bubble,
        term: mark.textContent!,
        box: mark.getBoundingClientRect(),
        why: info.why,
      } as Bubble
    const match = Array.from(spot.node.data.matchAll(wordPattern)).find(
      (token) => token.index <= point.offset && point.offset <= token.index + token[0].length,
    )
    if (match) {
      range.setStart(spot.node, match.index)
      range.setEnd(spot.node, match.index + match[0].length)
      const box = range.getBoundingClientRect()
      if (over(box)) return { ...bubble, term: match[0], box } as Bubble
    }
    range.selectNodeContents(spot.node)
    if (!Array.from(range.getClientRects()).some(over)) return
    return { ...bubble, box: new DOMRect(event.clientX, event.clientY, 2, 16) } as Bubble
  }
  /** English words in a translation can be looked up like any other. */
  function pairHit(pair: Element, point: Point | undefined, event: MouseEvent) {
    if (!point || !pair.contains(point.node)) return
    const text = point.node.textContent || ''
    const match = Array.from(text.matchAll(wordPattern)).find(
      (token) => token.index! <= point.offset && point.offset <= token.index! + token[0].length,
    )
    if (!match) return
    const range = document.createRange()
    range.setStart(point.node, match.index!)
    range.setEnd(point.node, match.index! + match[0].length)
    const box = range.getBoundingClientRect()
    if (event.clientX < box.left - 1 || event.clientX > box.right + 1 || event.clientY > box.bottom + 4)
      return
    let length = 0
    const sentence = sentences(text).find((part) => (length += part.length) >= match.index!) || text
    return {
      term: match[0],
      box,
      context: { text: sentence.trim(), original: pairs.sourceOf(pair), site: location.hostname },
      expanded: false,
    } as Bubble
  }
  async function show(candidate: Bubble, expanded = false) {
    if (candidate.item && !stillReadable(candidate.item)) return
    const ticket = ++serial
    const next = { ...candidate, expanded }
    selection = undefined
    menu = false
    challenge = undefined
    if (!candidate.term || expanded) {
      bubble = next
      paint()
    }
    if (!candidate.term) return
    try {
      const entry = await request<Entry>('lookup', { word: candidate.term, text: candidate.context.text })
      if (ticket !== serial || !active) return
      if (next.item && !stillReadable(next.item)) return close()
      bubble = next
      bubble.entry = entry
      paint()
      if (expanded && !next.quiz && !settings.profile.privateMode) {
        void request('card', { action: 'lookup', entry, context: candidate.context, local: localPage }).catch(
          fail,
        )
        void request('focus', { focus: { entry, context: candidate.context }, local: localPage }).catch(
          () => {},
        )
      }
      if (!next.quiz && (expanded ? settings.profile.voice.lookup : settings.profile.voice.hover))
        say(candidate.term)
    } catch (error) {
      if (ticket === serial && active) {
        close()
        fail(error)
      }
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
    if (
      !settings.profile.hoverHints ||
      bubble?.expanded ||
      selection ||
      event.buttons ||
      menu ||
      challenge ||
      selectionActive()
    )
      return
    const result = hit(event)
    if (!result) {
      if (lastKey) serial++
      clearTimeout(hoverTimer)
      lastKey = ''
      if (bubble && !hideTimer) delayedClose()
      return
    }
    clickGuard()
    hideTimer = 0
    const key = result.context.text + '|' + result.term + '|' + (result.term ? result.box.top : '')
    if (
      lastKey === key &&
      lastHover === result.item &&
      ((bubble && bubble.item === result.item && bubble.term === result.term) ||
        Math.hypot(event.clientX - hoverLeft, event.clientY - hoverTop) < 7)
    )
      return
    serial++
    hoverLeft = event.clientX
    hoverTop = event.clientY
    lastHover = result.item
    lastKey = key
    clearTimeout(hoverTimer)
    hoverTimer = window.setTimeout(() => {
      if (selectionActive() || (result.item && map.get(result.item.node) !== result.item)) return
      void show(result)
    }, 340)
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
      notify('这块内容不能选，换一块试试')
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
      notify('记住了，下次打开这个网站也生效')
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
    if (result?.term || result?.context.original) {
      clearTimeout(hoverTimer)
      void show(result, true)
    } else close()
  }
  function selectText(event: MouseEvent) {
    if (!event.isTrusted || mode || event.target === host || !syncLocation()) return
    const range = getSelection()
    if (!range?.rangeCount) return
    const fragment = range.getRangeAt(0).cloneContents()
    // A paragraph selected as a whole brings the line we put under it along.
    const extra = Array.from(fragment.querySelectorAll(`[${pairMark}],[data-rw-original]`))
    for (const line of extra) line.remove()
    const text = (extra.length ? fragment.textContent || '' : range.toString()).trim()
    if (!text || text.length > 2600 || sensitive(text)) return
    const container = range.getRangeAt(0).commonAncestorContainer
    const parent = container instanceof Element ? container : container.parentElement
    if (
      !parent ||
      parent.closest(ignored.replace(',[data-rw-part]', '')) ||
      ruleMatch(parent, settings.blocked)
    )
      return
    if (fragment.querySelector(ignored.replace(',[data-rw-part]', ''))) return
    const item = wrapped.get(parent.closest('[data-rw-part]') || parent) || map.get(container as Text)
    const block = foreign.blockOf(parent)
    close()
    const context = {
      text: item?.line?.text || text,
      original: item?.line && item.line.text !== item.source ? item.source : block?.source,
      site: location.hostname,
    }
    const box = range.getRangeAt(0).getBoundingClientRect()
    if (phrase.test(text) && text.split(/\s+/).length <= 4)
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
    followSpeech = true
    await speaker.play(
      items.map((item) => {
        const text = item.line?.text || item.source
        if (!item.originalOnly || /[a-z]/i.test(text)) return text
        return item.line?.marks.flatMap((mark) => mark.term || []).join('. ') || text
      }),
      settings.profile.voice,
      settings.profile.level,
      (index) => {
        if (reading === items[index]) return
        clearSpeak()
        reading = items[index]
        reading.reading = true
        const target = reading.wrap || reading.parent
        if (reading.wrap) reading.wrap.style.setProperty('outline', '2px solid #8cc63f', 'important')
        const box = target.getBoundingClientRect()
        if (followSpeech && (box.top > innerHeight - 70 || box.bottom < 0))
          target.scrollIntoView({ block: box.height > innerHeight ? 'start' : 'center', behavior: 'instant' })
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
      protectedLines: items.flatMap((item, index) => (item.locked ? [index] : [])),
    }
  }
  /** A page in another language is handed over translated, because the reader only knows Chinese and English. */
  async function foreignLesson(): Promise<Lesson> {
    const paragraphs = (
      await foreign.whole((done, all) => {
        if (done && done % 12 === 0) notify(`正在翻译全文 ${done} / ${all}`)
      })
    ).filter((text) => !sensitive(text))
    if (!paragraphs.length) throw Error('没有发现可阅读的正文')
    const heading = foreign.placed().find((block) => block.parent.closest('h1'))?.line?.text
    const title = heading || document.title
    return {
      id: 'a:' + hash(location.origin + location.pathname + paragraphs[0]),
      title: sensitive(title) ? '网页精读' : title.slice(0, 200),
      site: location.hostname,
      paragraphs,
      position: 0,
      notes: {},
      savedAt: 0,
      protectedLines: [],
    }
  }
  const lessonNow = async () => ((thirdPage() || whole()) && foreign.found() ? foreignLesson() : makeLesson())
  function openReader() {
    void lessonNow()
      .then((lesson) => request('reader', { lesson, local: localPage }))
      .catch(fail)
  }
  function onScroll(event: Event) {
    const container = event.target instanceof Element ? event.target : undefined
    if (
      container &&
      !container.contains(bubble?.item?.parent || null) &&
      (container.clientWidth < innerWidth * 0.3 || container.clientHeight < innerHeight * 0.35)
    )
      return
    scrollContainer = container
    lastScroll = performance.now()
    if (field) paint()
    lastInput = Date.now()
    clearTimeout(scrollTimer)
    if (!bubble?.expanded && (lastKey || bubble)) close()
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
  const pairs = createPairing({
    ignored: ignored.replace(`[${pairMark}],`, ''),
    foreign: (text) => !!tongueOf(text, tongue),
    blurred: () => settings.profile.pairBlur,
    async translate(text, to) {
      return (await translated(text, to)).text
    },
    failed(error) {
      fail(error)
      if (/引擎/.test(speakableError(error))) togglePairs(false)
    },
    changed: () => paint(),
  })
  const foreign = createForeign<Room>({
    ignored,
    css: inline,
    tongueOf: sourceTongue,
    blurred: () => !!settings.profile.wholeBlur && !pairing,
    sizes: (element) => {
      if (!whole()) return []
      const now = Number.parseFloat(getComputedStyle(element).fontSize)
      return [0.88, 0.78].filter((size) => now * size >= 11)
    },
    prose: (element) => !element.closest(chromeSelector),
    shape: () =>
      pairing
        ? 'pair'
        : asksOriginal
          ? undefined
          : thirdPage()
            ? settings.profile.foreignShape
            : settings.profile.wholeShape || settings.profile.foreignShape,
    allow: (element, text) =>
      !element.closest(safetySelector) &&
      !ruleMatch(element, settings.blocked) &&
      (settings.profile.interfaceText ||
        !element.closest(chromeSelector) ||
        ruleMatch(element, settings.included)) &&
      text.length < 6000,
    isLabel: (element, text) =>
      text.length <= 40 &&
      !/[，。！？；,!?;]/.test(text) &&
      (!!element.closest(controlSelector) || (text.length <= 12 && element.matches('a,span'))),
    isTight: (element) => isTight({ parent: element } as Fragment),
    measure: (element) => room({ parent: element } as Fragment),
    fits,
    hold: selectionActive,
    drawMark: (mark, text, parent, block) =>
      worthMarking([mark], parent, block).length
        ? drawMark(mark, text, parent)
        : document.createTextNode(text),
    ask: (asked) => request<Answer>('foreign', { ...asked, local: localPage }),
    failed: (_, from) => {
      if (from === 'zh' && !wholeOff) {
        // Better a mixed page than one where nothing happens.
        wholeOff = true
        const next = askedSettings()
        stop()
        start(next)
      } else paint()
    },
    changed: () => {
      if (active) paint()
    },
  })
  const captions = createCaptions({
    enabled: () => active && settings.profile.subtitles,
    target: aim,
    async translate(text, to) {
      return (await translated(text, to, true)).text
    },
    show(next) {
      caption = next
      // In full screen only the full-screen element is drawn, so the overlay moves into it.
      const stage = document.fullscreenElement
      const home = stage && !(stage instanceof HTMLVideoElement) ? stage : document.documentElement
      if (host.parentElement !== home) home.append(host)
      paint()
    },
  })
  function translated(text: string, to: Language, localOnly = false) {
    const from = tongueOf(text, tongue)
    return request<{ text: string; by: string }>('translate', { text, to, from, localOnly, local: localPage })
  }
  /** What a selection or a subtitle should be translated into. */
  function aim(text: string): Language | undefined {
    if (!tongueOf(text, tongue)) return otherLanguage(text, true)
    return settings.profile.foreignShape === 'english' ? 'en' : 'zh'
  }
  /** The settings as the reader chose them, without what the side-by-side view changed for this page. */
  function askedSettings(): Settings {
    return { ...settings, profile: { ...settings.profile, originalOnly: asksOriginal } }
  }
  function togglePairs(on = !pairing) {
    if (!active || pairing === on) return
    const next = askedSettings()
    pairing = on
    stop()
    start(next)
  }
  /** Shows the original page and leaves the switch in the corner. */
  function rest(options: Settings, byHand = false) {
    stop()
    resting = options
    offered = byHand
    darkPage = readTone()
    if (!options.profile.dockOn) return
    document.documentElement.append(host)
    paint()
  }
  function unrest() {
    if (!resting) return
    resting = undefined
    render(null, root)
    host.remove()
  }
  function switchOff() {
    rest(askedSettings(), true)
    void request('changed', { off: true }).catch(() => {})
  }
  const typed = 'input[type="password"],input[autocomplete^="cc-"],input[autocomplete="one-time-code"]'
  function focusField(event: FocusEvent) {
    const target = event.composedPath()[0]
    if (!(target instanceof HTMLElement) || target === host) return
    if (!settings.profile.writeHelp) return
    const box = target.getBoundingClientRect()
    const writes =
      target instanceof HTMLTextAreaElement
        ? !target.readOnly && !target.disabled
        : target.isContentEditable && !target.closest('.monaco-editor,.CodeMirror')
    if (!writes || target.matches(typed) || box.width < 160 || box.height < 24) return
    if (ruleMatch(target, settings.blocked) || target.closest('[data-private]')) return
    field = target
    draft = undefined
    paint()
  }
  function leaveField() {
    window.setTimeout(() => {
      if (!field || draft || document.activeElement === field || field.contains(document.activeElement))
        return
      field = undefined
      paint()
    }, 180)
  }
  /** Reads the text box only now, because the reader asked for it, and translates it on this computer. */
  async function translateDraft() {
    const target = field
    if (!target) return
    let text = '',
      start = 0,
      end = 0,
      range: Range | undefined
    if (target instanceof HTMLTextAreaElement) {
      start = target.selectionStart
      end = target.selectionEnd
      if (start === end) {
        start = 0
        end = target.value.length
      }
      text = target.value.slice(start, end)
    } else {
      const chosen = getSelection()
      if (chosen?.rangeCount && !chosen.isCollapsed && target.contains(chosen.anchorNode))
        range = chosen.getRangeAt(0).cloneRange()
      else {
        range = document.createRange()
        range.selectNodeContents(target)
      }
      text = range.toString()
    }
    if (!text.trim()) {
      notify('先在输入框里写点中文')
      return
    }
    if (text.length > 4000) {
      notify('太长了，请先选中一段')
      return
    }
    const to = otherLanguage(text, true) || 'en'
    const mine: Draft = { text: '', to, start, end, range, source: text }
    draft = mine
    paint()
    try {
      mine.text = (await translated(text, to, true)).text
    } catch (error) {
      mine.error = speakableError(error)
    }
    if (draft === mine) paint()
  }
  function applyDraft() {
    const target = field,
      mine = draft
    draft = undefined
    if (target?.isConnected && mine?.text) {
      target.focus()
      let same = true
      if (target instanceof HTMLTextAreaElement) {
        same = target.value.slice(mine.start, mine.end) === mine.source
        if (same) target.setSelectionRange(mine.start, mine.end)
      } else if (mine.range) {
        same = mine.range.toString() === mine.source
        const chosen = getSelection()
        if (same) {
          chosen?.removeAllRanges()
          chosen?.addRange(mine.range)
        }
      }
      // This is the only way to insert text that the page notices and that Ctrl+Z takes back.
      if (!same) notify('输入框的内容已经变了，没有替换')
      else if (!document.execCommand('insertText', false, mine.text))
        notify('这个输入框不能自动替换，请用复制')
    }
    paint()
  }
  async function copy(text: string) {
    try {
      await navigator.clipboard.writeText(text)
      notify('已复制')
    } catch {
      notify('浏览器不让复制，请手动选中')
    }
  }
  function keydown(event: KeyboardEvent) {
    if (event.isTrusted && event.altKey && event.shiftKey && event.code === 'KeyW' && field) {
      event.preventDefault()
      void translateDraft()
      return
    }
    if (['PageDown', 'PageUp', 'ArrowDown', 'ArrowUp', 'Home', 'End', ' '].includes(event.key))
      followSpeech = false
    if (event.key === 'Escape') {
      mode = ''
      menu = false
      draft = undefined
      selected = undefined
      challenge = undefined
      speaker.stop()
      clearSpeak()
      close()
    }
  }
  function start(options: Settings) {
    if (!document.body || document.contentType !== 'text/html') return state()
    unrest()
    scope = options.scope
    if (active) {
      update(options)
      restyle()
      paint()
      return state()
    }
    asksOriginal = options.profile.originalOnly
    tongue = readTongue()
    tongueChecks = 2
    if (options.profile.pairEnglish && !pairing && tongue === 'en' && mostlyEnglish()) pairing = true
    settings = { ...options, profile: { ...options.profile, originalOnly: asksOriginal || pairing } }
    darkPage = readTone()
    active = true
    sentCount = -1
    spot = undefined
    welcomeUntil = performance.now() + 5000
    epoch++
    lastInput = lastActivity = Date.now()
    lastURL = pageLocation()
    lastError = ''
    autoStarted = false
    pageLesson = ''
    localPage = false
    localPage = staysHere()
    trail = []
    quizzes.clear()
    quizCount = 0
    document.documentElement.append(host)
    controller = new AbortController()
    const signal = controller.signal
    enableHighlights()
    document.addEventListener(
      'pointerdown',
      (event) => {
        if (event.target === host) return
        serial++
        dragging = true
        followSpeech = false
        clearTimeout(hoverTimer)
        lastKey = ''
      },
      { capture: true, passive: true, signal },
    )
    const release = () => {
      dragging = false
      requestFlush()
    }
    window.addEventListener('pointerup', release, { capture: true, signal })
    window.addEventListener('pointercancel', release, { capture: true, signal })
    window.addEventListener('blur', release, { signal })
    document.addEventListener(
      'selectionchange',
      () => {
        keepSelected()
        requestFlush()
        applyUpgrades()
      },
      { signal },
    )
    window.addEventListener(
      'wheel',
      () => {
        followSpeech = false
      },
      { passive: true, signal },
    )
    document.addEventListener('mousemove', move, { capture: true, passive: true, signal })
    document.addEventListener('click', click, { capture: true, signal })
    document.addEventListener('mouseup', selectText, { capture: true, signal })
    document.addEventListener('keydown', keydown, { capture: true, signal })
    document.addEventListener('focusin', focusField, { capture: true, signal })
    document.addEventListener('focusout', leaveField, { capture: true, signal })
    window.addEventListener('scroll', onScroll, { capture: true, passive: true, signal })
    window.addEventListener('resize', close, { signal })
    window.addEventListener(
      'pagehide',
      () => {
        report()
        if (scope === 'page') stop()
        else {
          speaker.stop()
          clearSpeak()
        }
      },
      { signal },
    )
    document.addEventListener(
      'visibilitychange',
      () => {
        if (document.hidden) report()
      },
      { signal },
    )
    window.addEventListener('hashchange', syncLocation, { signal })
    window.addEventListener('popstate', syncLocation, { signal })
    observe()
    if (pairing || whole() || (!asksOriginal && settings.profile.foreignShape)) foreign.start()
    if (pairing) pairs.start()
    captions.start()
    clock = window.setInterval(heartbeat, 1000)
    paint()
    return state()
  }
  let tongueChecks = 0
  function readTongue() {
    const article = document.querySelector<HTMLElement>('article,main,[role="main"]')?.innerText || ''
    return pageTongue(
      document.documentElement.lang,
      (article.trim().length > 200 ? article : document.body.innerText).slice(0, 4000),
    )
  }
  /** A page that draws itself late may have had no text to judge by at first. */
  function recheckTongue() {
    if (!tongueChecks || performance.now() < welcomeUntil - 2500 * tongueChecks) return false
    tongueChecks--
    const found = readTongue()
    if (found === tongue || selectionActive() || bubble || foreign.placed().length) return false
    const next = askedSettings()
    stop()
    start(next)
    tongueChecks = 0
    return true
  }
  function mostlyEnglish() {
    const text = document.body.innerText.slice(0, 6000)
    return otherLanguage(text) === 'zh' && (text.match(/[\u3400-\u9fff]/g)?.length || 0) < 60
  }
  /** Takes new settings while keeping what the side-by-side view needs. */
  function update(next: Partial<Settings> & { profile: Settings['profile'] }) {
    asksOriginal = next.profile.originalOnly
    Object.assign(settings, next, { profile: { ...next.profile, originalOnly: asksOriginal || pairing } })
  }
  function stop() {
    if (!active) return
    report()
    pairs.stop()
    captions.stop()
    foreign.stop()
    taught.clear()
    clearTimeout(freshTimer)
    field = draft = caption = spot = undefined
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
      flushTimer,
      challengeTimer,
    ])
      clearTimeout(timer)
    for (const item of map.values()) removeItem(item, true)
    cancelAnimationFrame(frame)
    frame = flushTimer = workTimer = scanTimer = lastScroll = 0
    scrollContainer = undefined
    dragging = followSpeech = false
    disableHighlights()
    resets = new WeakMap()
    unstable = new WeakSet()
    unstableSections = new WeakSet()
    cleanupDetached = false
    inRange.clear()
    completed.clear()
    upgrades.clear()
    groups.clear()
    ready.clear()
    priority.clear()
    shown.clear()
    pendingScans.clear()
    readLater.clear()
    working = total = markCount = changedCount = readingSeconds = challengeTimer = 0
    menu = mini = false
    selection = bubble = challenge = selected = undefined
    mode = toast = lastKey = ''
    lastHover = undefined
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
          unrest()
          break
        case 'rest':
          rest(message)
          break
        case 'pair':
          togglePairs()
          break
        case 'settings': {
          if (resting) {
            resting = { ...resting, ...message, scope: resting.scope, muted: resting.muted }
            if (resting!.profile.dockOn && !host.isConnected) document.documentElement.append(host)
            else if (!resting!.profile.dockOn) host.remove()
            paint()
          }
          if (!active) break
          const again = wholeOff
          wholeOff = false
          if (
            again ||
            asksOriginal !== message.profile.originalOnly ||
            (message.profile.plan && settings.profile.plan !== message.profile.plan)
          ) {
            stop()
            start({ ...message, scope })
            break
          }
          const old = settings.profile.interfaceText
          const { markStyle, changeStyle, pairBlur } = settings.profile
          update(message)
          if (markStyle !== settings.profile.markStyle || changeStyle !== settings.profile.changeStyle)
            restyle()
          if (pairBlur !== settings.profile.pairBlur) pairs.restyle()
          if (!settings.profile.writeHelp) field = draft = undefined
          foreign.retry()
          if (!settings.profile.hoverHints && !bubble?.expanded) close()
          if (old !== settings.profile.interfaceText) {
            for (const item of map.values()) if (!allowed(item.parent, item.source)) removeItem(item, true)
            scan(document.body)
          }
          if (settings.profile.privateMode) {
            pageLesson = ''
            tally = { words: 0, english: 0, seconds: 0, sample: '' }
            challenge = undefined
            readingSeconds = 0
            speaker.stop()
            clearSpeak()
            close()
          }
          paint()
          break
        }
        case 'reader':
        case 'capture': {
          void lessonNow()
            .then((lesson) => request(message.readweave, { lesson, local: localPage }))
            .then(
              () => reply({ ok: true }),
              (error) => reply({ error: speakableError(error) }),
            )
          return true
        }
        case 'include':
        case 'exclude':
          mode = message.readweave
          menu = false
          notify('点一下要选的区域，按 Esc 取消')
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

  // A page chosen in advance starts by itself. Pages that build themselves from server markup get to finish first,
  // otherwise their framework would throw our changes away and draw everything twice.
  const begin = async () => {
    const options = await request<Settings | null>('hello', {}).catch(() => null)
    if (!options || active || resting) return
    if (options.muted) rest(options)
    else start(options)
  }
  const hydrates = document.querySelector(
    '#__next,#__nuxt,#__NEXT_DATA__,#___gatsby,[data-reactroot],[data-server-rendered],[data-v-app],[ng-version],astro-island,#root,#app',
  )
  if (document.readyState === 'complete' || !hydrates) void begin()
  else {
    let begun = false
    const once = () => {
      if (!begun) window.setTimeout(() => void begin(), 250)
      begun = true
    }
    window.addEventListener('load', once, { once: true })
    window.setTimeout(once, 2200)
  }

  function QuizCard({ value }: { value: Bubble }) {
    const [open, setOpen] = useState(false)
    const { entry, box, quiz } = value
    const above = box.bottom > innerHeight * 0.58
    const grade = (result: number) => {
      void request('card', { id: entry?.id, action: 'grade', grade: result, skill: 'recall' })
        .then(() => notify(result === 2 ? '记得真牢，下次隔久一点' : '好，过些天再见'))
        .catch(fail)
      close()
    }
    return (
      <div
        class="panel bubble"
        role="group"
        aria-label="小测试"
        style={{
          left: innerWidth < 480 ? 10 : Math.max(10, Math.min(box.left - 20, innerWidth - 374)),
          ...(above
            ? { bottom: Math.max(10, innerHeight - box.top + 9) }
            : { top: Math.max(10, box.bottom + 9) }),
        }}
        onMouseEnter={clickGuard}
        onMouseLeave={delayedClose}
      >
        <div class="head">
          <b>{open ? value.term : '这里是哪个英语表达？'}</b>
          <button class="icon close" title="关闭" aria-label="关闭" onClick={close}>
            <X size={16} />
          </button>
        </div>
        <p class="gloss">
          {value.chinese && value.chinese !== value.context.text
            ? value.chinese
            : entry?.meaning.split('\n')[0] || '…'}
        </p>
        <div class="line actions">
          {open ? (
            ['忘了', '模糊', '记得'].map((label, result) => (
              <button class={result === 2 ? 'primary' : 'plain'} onClick={() => grade(result)}>
                {label}
              </button>
            ))
          ) : (
            <button
              class="primary"
              onClick={() => {
                if (quiz) reveal(quiz)
                setOpen(true)
              }}
            >
              想好了，看答案
            </button>
          )}
        </div>
      </div>
    )
  }
  function BubbleCard({ value }: { value: Bubble }) {
    const [more, setMore] = useState(false),
      [editing, setEditing] = useState(''),
      [answer, setAnswer] = useState(''),
      [busy, setBusy] = useState(false)
    const { entry, context, item, selection: passage, box, term } = value
    const expanded = value.expanded || more
    const above = box.bottom > innerHeight * 0.58
    const narrow = innerWidth < 480
    const style = {
      left: narrow ? 10 : Math.max(10, Math.min(box.left - 20, innerWidth - 374)),
      ...(above
        ? { bottom: Math.max(10, innerHeight - box.top + 9), maxHeight: Math.max(135, box.top - 25) }
        : { top: Math.max(10, box.bottom + 9), maxHeight: Math.max(135, innerHeight - box.bottom - 24) }),
    }
    const sources = entry?.sources?.length
      ? entry.sources
      : [{ id: 'zh', name: '', text: entry?.meaning || '' }]
    const update = async (action: string, fields: Record<string, unknown> = {}) => {
      try {
        const result = await request<Card>('card', { entry, action, context, local: localPage, ...fields })
        if (entry) {
          entry.saved = result.saved
          entry.pinned = result.pinned
          entry.meaning = result.meaning
          paint()
        }
        notify(
          action === 'pin'
            ? '已标为掌握，以后不再提示'
            : action === 'grade'
              ? `${span(result.interval)}后再复习`
              : action === 'save'
                ? '已收藏，会安排复习'
                : '已更新',
        )
        return true
      } catch (error) {
        fail(error)
        return false
      }
    }
    const launch = () => {
      if (settings.profile.privateMode) {
        notify('隐私模式下不能打开侧栏，可以直接在这里查')
        return
      }
      void request('focus', {
        open: true,
        focus: { entry, context, selection: passage },
        local: localPage,
      }).catch(fail)
    }
    const explain = async () => {
      setBusy(true)
      try {
        const result = await stream(
          'explain',
          { text: `选中：${passage || term || context.text}\n上下文：${context.text}`, local: localPage },
          setAnswer,
        )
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
          notify('记住了，下次在这个网站读到同一句时生效')
        } catch (error) {
          fail(error)
          return
        }
      }
      setEditing('')
    }
    const facts = entry
      ? [
          entry.phonetic && `/${entry.phonetic}/`,
          entry.lemma !== normalize(entry.word) && `原形 ${entry.lemma}`,
          entry.sense,
          value.why,
        ].filter(Boolean)
      : []
    return (
      <div
        class="panel bubble"
        role="group"
        aria-label={term || (passage ? '选区精读' : '原文对照')}
        style={style}
        onMouseEnter={clickGuard}
        onMouseLeave={delayedClose}
      >
        <div class="head">
          {term ? <h3>{term}</h3> : <b>{passage ? '选区精读' : '原文对照'}</b>}
          <button class="icon" title="朗读" aria-label="朗读" onClick={() => say(term || context.text)}>
            <Volume2 size={17} />
          </button>
          <button class="icon close" title="关闭" aria-label="关闭" onClick={close}>
            <X size={16} />
          </button>
        </div>
        {value.chinese && value.chinese !== context.text && (
          <p class="chinese">
            <small>这里的中文</small>
            {value.chinese}
          </p>
        )}
        {facts.length > 0 && (
          <p class="facts">
            {facts.map((fact) => (
              <span>{fact}</span>
            ))}
          </p>
        )}
        {entry &&
          (expanded ? sources : sources.slice(0, 1)).map(({ id, name, text }) => (
            <p class={id === 'en' ? 'gloss latin' : 'gloss'}>
              {expanded && sources.length > 1 && <small>{name}</small>}
              {text
                .split('\n')
                .slice(0, expanded ? 6 : id === 'en' ? 1 : 2)
                .join('\n')
                .slice(0, expanded ? 900 : 160) || '词典没有收录这个意思，可以自己补一条，或请 AI 解析。'}
            </p>
          ))}
        {entry && expanded && (
          <div class="more">
            {entry.collocations && <p>{entry.collocations}</p>}
            {entry.roots && <p>{entry.roots}</p>}
            {entry.example && <p class="latin">{entry.example}</p>}
            {(entry.rank > 0 || entry.tags) && (
              <p class="facts">
                {entry.rank > 0 && <span>词频第 {entry.rank}</span>}
                {entry.tags
                  .split(' ')
                  .filter(Boolean)
                  .map((tag) => (
                    <span>{exams[tag] || tag.toUpperCase()}</span>
                  ))}
              </p>
            )}
            {settings.profile.webDicts.length > 0 && (
              <p class="facts links">
                <span>网上词典</span>
                {settings.profile.webDicts.map((id) => {
                  const [name, address] = webDictionaries[id]
                  return (
                    <a href={address(entry.lemma)} target="_blank" rel="noopener noreferrer">
                      {name}
                    </a>
                  )
                })}
              </p>
            )}
          </div>
        )}
        {term && !entry && <p class="facts">正在查词典…</p>}
        {value.third && <Meaning value={value} />}
        {passage && <p class="gloss latin">{passage.slice(0, 500)}</p>}
        {passage && settings.profile.selectTranslate && <Translation text={passage} />}
        {context.original && !value.third && (
          <div class="original">
            <small>原句</small>
            <p>
              {changes(context.text, context.original).map((part) =>
                part.changed ? <mark>{part.text}</mark> : part.text,
              )}
            </p>
            {expanded && (
              <>
                <small>现在显示的</small>
                <p>
                  {changes(context.original, context.text).map((part) =>
                    part.changed ? <mark>{part.text}</mark> : part.text,
                  )}
                </p>
                {item?.line?.reason && <small>{item.line.reason}</small>}
              </>
            )}
          </div>
        )}
        {!term && !passage && !context.original && <p class="facts">这段内容需要准确，保留原文。</p>}
        {editing && (
          <form onSubmit={saveEdit} class="edit">
            <small>
              {editing === 'word' ? '改成你的释义' : '改这一段。留空就保留原文，只对这个网站的同一段生效。'}
            </small>
            <textarea
              name="replacement"
              aria-label={editing === 'word' ? '释义' : '改写'}
              defaultValue={editing === 'word' ? entry?.meaning : item?.line?.text}
            />
            <div class="line">
              <button type="submit" class="primary">
                保存
              </button>
              <button type="button" onClick={() => setEditing('')}>
                取消
              </button>
            </div>
          </form>
        )}
        {answer && <p class={busy ? 'answer live' : 'answer'}>{answer}</p>}
        <div class="line actions">
          {entry && (
            <button class={entry.saved ? 'plain' : 'primary'} onClick={() => update('save')}>
              {entry.saved && <Check size={14} />}
              {entry.saved ? '已收藏' : '收藏'}
            </button>
          )}
          {!expanded && entry ? (
            <button
              class="plain"
              onClick={() => {
                setMore(true)
                void show(value, true)
              }}
            >
              完整释义
            </button>
          ) : (
            <>
              <button class="plain" disabled={busy} onClick={explain}>
                {busy ? '解析中…' : 'AI 解析'}
              </button>
              <button class="plain" onClick={launch}>
                深入学习
              </button>
            </>
          )}
        </div>
        {(entry ? expanded : context.original && !value.third) && (
          <div class="line quiet">
            {expanded && entry && (
              <>
                <button onClick={() => update('pin', { pin: 'known' })}>已掌握</button>
                <button onClick={() => update('grade', { grade: 1, skill: 'read' })}>模糊</button>
                <button onClick={() => update('grade', { grade: 0, skill: 'read' })}>不认识</button>
                <button onClick={() => setEditing('word')}>改释义</button>
              </>
            )}
            {context.original && !value.third && (
              <>
                <button onClick={() => void rate('difficult')}>没看懂</button>
                <button onClick={() => void rate('wrong')}>改写有误</button>
                <button onClick={() => setEditing('sentence')}>纠正</button>
              </>
            )}
          </div>
        )}
      </div>
    )
  }
  /** What a sentence from a page in another language means, with the original for whoever reads that too. */
  function Meaning({ value }: { value: Bubble }) {
    const { third, context } = value
    const [chinese, setChinese] = useState(third!.chinese)
    useEffect(() => {
      if (!chinese)
        void translated(third!.english, 'zh').then(
          ({ text }) => setChinese(text),
          () => {},
        )
    }, [])
    return (
      <div class="original">
        {third!.tongue === 'zh' ? (
          <p>{context.original}</p>
        ) : (
          <>
            {chinese !== context.text && <p>{chinese || '…'}</p>}
            <p class="facts" lang={third!.tongue}>
              {tongueName(third!.tongue)}：{context.original}
            </p>
          </>
        )}
      </div>
    )
  }
  function Translation({ text }: { text: string }) {
    const [result, setResult] = useState<{ text: string; by?: string }>()
    useEffect(() => {
      const to = tongueOf(text, tongue) ? 'zh' : otherLanguage(text, true)
      if (!to) return
      void translated(text, to).then(setResult, (error) => setResult({ text: speakableError(error) }))
    }, [])
    if (!tongueOf(text, tongue) && !otherLanguage(text, true)) return null
    return (
      <div class="answer" aria-label="翻译">
        <div class="spread">
          <small>{result?.by || (result ? '没有译出来' : '正在翻译…')}</small>
          {result?.by && (
            <button
              class="icon"
              title="复制译文"
              aria-label="复制译文"
              onClick={() => void copy(result.text)}
            >
              <Copy size={15} />
            </button>
          )}
        </div>
        {result && <p>{result.text}</p>}
      </div>
    )
  }
  function Writer() {
    const box = field!.getBoundingClientRect()
    if (box.bottom < 0 || box.top > innerHeight) return null
    const right = Math.max(10, innerWidth - box.right)
    const above = box.top > 46
    // Keeps the caret and the selection in the text box while the overlay is used.
    const hold = (event: MouseEvent) => event.preventDefault()
    if (!draft)
      return (
        <button
          class="panel chip"
          style={above ? { right, bottom: innerHeight - box.top + 6 } : { right, top: box.bottom + 6 }}
          title="把输入框里的中文译成英语，只在本机翻译（Alt+Shift+W）"
          onMouseDown={hold}
          onClick={() => void translateDraft()}
        >
          <Languages size={15} />
          译成英语
        </button>
      )
    const high = box.top > innerHeight * 0.45
    return (
      <div
        class="panel bubble writer"
        role="group"
        aria-label="写作翻译"
        style={
          high
            ? { right, bottom: innerHeight - box.top + 6, maxHeight: box.top - 20 }
            : { right, top: box.bottom + 6, maxHeight: Math.max(150, innerHeight - box.bottom - 20) }
        }
        onMouseDown={hold}
      >
        <small>{draft.error ? '没有译出来' : draft.text ? '本机翻译' : '正在翻译…'}</small>
        {(draft.text || draft.error) && <p class="gloss">{draft.error || draft.text}</p>}
        <div class="line">
          {draft.text && (
            <>
              <button class="primary" onClick={applyDraft}>
                替换
              </button>
              <button class="plain" onClick={() => void copy(draft!.text)}>
                复制
              </button>
            </>
          )}
          <button
            onClick={() => {
              draft = undefined
              paint()
            }}
          >
            关闭
          </button>
        </div>
      </div>
    )
  }
  function Switch({ on, change }: { on: boolean; change: () => void }) {
    return (
      <button
        class="switch"
        role="switch"
        aria-checked={on}
        aria-label={on ? '织读已开，点一下看原网页' : '织读已关，点一下打开'}
        title={on ? '点一下关掉，看原网页（Alt+Shift+E）' : '点一下打开（Alt+Shift+E）'}
        onClick={change}
      >
        <i />
      </button>
    )
  }
  const modeName = (mode: Mode) => modes.find(([id]) => id === mode)![1]
  const setMode = (mode: Mode) => void request('mode', { mode }).catch(fail)
  async function again() {
    try {
      await request('renew')
      foreign.retry()
    } catch (error) {
      fail(error)
    }
  }
  /** Says what this page is being turned into, or what is needed first. */
  function ThirdLabel() {
    const name = tongueName(tongue),
      missing = foreign.missing(tongue)
    if (/^download/.test(missing))
      return (
        <button
          class="plain small"
          title={`下载一次，以后${name}网页都在这台电脑上翻译`}
          onClick={() => void request('open', { route: 'pack/' + tongue }).catch(fail)}
        >
          下载{name}翻译
        </button>
      )
    if (missing === 'unavailable')
      return (
        <span class="label" title="这个浏览器不能在本机翻译这种语言">
          {name} · 暂时不能翻译
        </span>
      )
    if (missing)
      return (
        <button class="plain small" title={missing} onClick={() => void again()}>
          {name}没译成，再试一次
        </button>
      )
    if (foreign.busy() && !foreign.placed().length) return <span class="label">{name} · 正在翻译</span>
    const shape = pairing ? 'pair' : settings.profile.foreignShape
    return (
      <span class="label">
        {name} → {shape === 'english' ? '英语' : shape === 'pair' ? '英语加中文' : '中英混排'}
      </span>
    )
  }
  function Resting() {
    const { muted, profile, scope } = resting!
    if (!profile.dockOn) return null
    return (
      <>
        <div class="panel dock resting open">
          <button
            class="icon"
            title="收起，刷新后再出现"
            aria-label="收起"
            onClick={() => {
              host.remove()
            }}
          >
            <X size={14} />
          </button>
          <span class="label">{muted ? '这个网站已关' : '正在看原网页'}</span>
          {offered && !muted && scope !== 'page' && scope !== 'tab' && (
            <button class="plain small" onClick={() => void request('stopHere').catch(() => {})}>
              这个网站以后都关
            </button>
          )}
          <Switch on={false} change={() => void request('resume').catch(() => {})} />
        </div>
      </>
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
        {bubble &&
          (bubble.quiz ? (
            <QuizCard key={'quiz|' + bubble.term} value={bubble} />
          ) : (
            <BubbleCard key={bubble.term + '|' + bubble.context.text} value={bubble} />
          ))}
        {field && <Writer />}
        {caption && (
          <p
            class="caption"
            style={{
              left: caption.left,
              width: caption.width,
              bottom: caption.bottom,
              fontSize: caption.size + 'px',
            }}
          >
            <span>{caption.text}</span>
          </p>
        )}
        {toast && (
          <div class="toast" role="status">
            {toast}
          </div>
        )}
        {challenge && !bubble && (
          <div class="panel challenge">
            <div class="spread">
              <small>还记得它吗？</small>
              <button
                class="icon"
                aria-label="跳过"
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
                <p class="gloss">{challenge.meaning}</p>
                <div class="line">
                  {['忘了', '模糊', '记得'].map((label, index) => (
                    <button
                      class={index === 2 ? 'primary' : 'plain'}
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
                class="plain"
                onClick={() => {
                  answered = true
                  paint()
                }}
              >
                想好了，看答案
              </button>
            )}
          </div>
        )}
        {menu && (
          <div class="panel menu" role="group" aria-label="更多选项">
            <small>
              {lastError ||
                `${thirdPage() ? tongueName(tongue) + '网页 · ' : ''}${localPage ? '这页只在本机改写' : settings.profile.originalOnly ? '原文高亮' : settings.profile.remotePages ? 'AI 改写' : '本机改写'} · 改了 ${changedCount + foreign.placed().length} 处 · ${markCount} 处值得学`}
            </small>
            <div class="shapes three" role="group" aria-label="模式">
              {modes.map(([mode, label]) => (
                <button aria-pressed={settings.profile.mode === mode} onClick={() => setMode(mode)}>
                  {label}
                </button>
              ))}
            </div>
            {thirdPage() && (
              <div class="shapes" role="group" aria-label="其他语言的网页怎么显示">
                {(
                  [
                    ['auto', '跟着水平'],
                    ['english', '英语'],
                    ['mixed', '中英混排'],
                    ['pair', '英语加中文'],
                  ] as const
                ).map(([shape, label]) => (
                  <button
                    aria-pressed={settings.profile.foreignPages === shape}
                    onClick={() => void request('shape', { shape }).catch(fail)}
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}
            {(
              [
                [
                  BookOpen,
                  '沉浸阅读器',
                  () => {
                    menu = false
                    openReader()
                  },
                ],
                [
                  MousePointer2,
                  '加入一块区域',
                  () => {
                    mode = 'include'
                    menu = false
                    notify('点一下要加入的区域，按 Esc 取消')
                  },
                ],
                [
                  EyeOff,
                  '不处理某块区域',
                  () => {
                    mode = 'exclude'
                    menu = false
                    notify('点一下不想处理的区域，按 Esc 取消')
                  },
                ],
                [Settings2, '设置', () => void request('open', { route: 'settings' }).catch(fail)],
                [
                  Minimize2,
                  '收起工具条',
                  () => {
                    menu = false
                    mini = true
                  },
                ],
                [Power, '这个网站以后都关', () => void request('stopHere').catch(fail)],
              ] as const
            ).map(([Icon, label, run]) => (
              <button
                onClick={() => {
                  run()
                  paint()
                }}
              >
                <Icon size={16} />
                {label}
              </button>
            ))}
            <div class="line pace">
              <small>这页读起来</small>
              {(
                [
                  ['easy', '太容易'],
                  ['difficult', '有点难'],
                ] as const
              ).map(([reason, label]) => (
                <button
                  class="plain"
                  onClick={() => {
                    menu = false
                    void rate(reason)
                    paint()
                  }}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        )}
        {settings.profile.dockOn && (
          <div class={'panel dock' + (mini ? ' mini' : '') + (menu || speaker.playing ? ' open' : '')}>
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
              <span class={'dot' + (working ? ' busy' : '')} />
              {!mini && <span class="name">织读</span>}
            </button>
            {!mini && (
              <>
                {thirdPage() && (pairing || settings.profile.foreignShape) && (pairing || !asksOriginal) ? (
                  <ThirdLabel />
                ) : pairing ? (
                  <span class="label">双语对照</span>
                ) : wholeOff && settings.profile.wholeShape && !asksOriginal ? (
                  <button
                    class="plain small"
                    title="下载一次，以后整页都能在这台电脑上译成英语。现在先中英混排"
                    onClick={() => void request('open', { route: 'welcome/3' }).catch(fail)}
                  >
                    下载翻译
                  </button>
                ) : whole() && foreign.placed().length ? (
                  <span class="label">{foreign.busy() ? '正在翻译' : ''}</span>
                ) : changedCount ? (
                  <button class="count" title="跳到下一处改动" onClick={() => jump(1)}>
                    <span class="name">改了</span> {changedCount} 处
                  </button>
                ) : markCount && !settings.profile.originalOnly ? (
                  <span class="label">{markCount} 处值得学</span>
                ) : (
                  <span class="label">
                    {working || ready.size
                      ? '正在准备'
                      : settings.profile.originalOnly
                        ? '只标注'
                        : settings.profile.privateMode
                          ? '隐私模式'
                          : ''}
                  </span>
                )}
                <button
                  class="mode"
                  title={`现在是「${modeName(settings.profile.mode)}」。点一下换成「${modeName(nextMode(settings.profile.mode))}」`}
                  aria-pressed={settings.profile.mode !== 'daily'}
                  onClick={() => setMode(nextMode(settings.profile.mode))}
                >
                  {modeName(settings.profile.mode)}
                </button>
                <span class="tools">
                  {changedCount > 0 && (
                    <>
                      <button
                        class="icon"
                        title="上一处改动"
                        aria-label="上一处改动"
                        onClick={() => jump(-1)}
                      >
                        <ChevronUp size={18} />
                      </button>
                      <button class="icon" title="下一处改动" aria-label="下一处改动" onClick={() => jump(1)}>
                        <ChevronDown size={18} />
                      </button>
                    </>
                  )}
                  <button
                    class="icon"
                    title={pairing ? '关闭双语对照' : '双语对照：每段下面加另一种语言（Alt+Shift+A）'}
                    aria-label="双语对照"
                    aria-pressed={pairing}
                    onClick={() => togglePairs()}
                  >
                    <Languages size={17} />
                  </button>
                  <button class="icon" title="沉浸阅读器" aria-label="沉浸阅读器" onClick={openReader}>
                    <BookOpen size={17} />
                  </button>
                  <button
                    class="icon"
                    title={speaker.playing ? '停止朗读' : '从这里朗读'}
                    aria-label={speaker.playing ? '停止朗读' : '从这里朗读'}
                    onClick={() => void readPage()}
                  >
                    {speaker.playing ? <Pause size={17} /> : <Volume2 size={17} />}
                  </button>
                  <button
                    class="icon"
                    title="更多选项"
                    aria-label="更多选项"
                    aria-expanded={menu}
                    onClick={() => {
                      menu = !menu
                      challenge = undefined
                      close()
                    }}
                  >
                    <MoreHorizontal size={18} />
                  </button>
                </span>
              </>
            )}
            <Switch on change={switchOff} />
          </div>
        )}
      </>
    )
  }
}
