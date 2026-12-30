// Pages in a third language. A whole sentence is translated at once, links included, because pieces of a
// sentence cannot be translated apart. The site's own nodes stay in the page, hidden, and come back unharmed.
import type { Line, Mark } from './model.ts'
import { lineFor, veil } from './pair.ts'
import { splitSentences, type Shape } from './tongue.ts'

export const foreignMark = 'data-rw-foreign'
export type Woven = {
  text: string
  /** Where each sentence ends in the new text, with both translations of it. */
  parts: { end: number; english: string; chinese: string }[]
  links: { part: number; id: number; start: number; end: number }[]
  marks: Mark[]
  /** For a button or a menu: the Chinese, which needs less room. */
  short?: string
}
export type Asked = {
  from: string
  shape: Shape
  items: { parts: string[]; gaps: string[]; label: boolean }[]
}
/** `failed` says why not one of the lines could be translated. */
export type Answer = { items?: (Woven | null)[]; missing?: string; failed?: string }
type Link = { element: Element; start: number; end: number; fixed: boolean; part: number; id: number }
type Atom = { element: Element; at: number }
export type Block = {
  parent: Element
  nodes: ChildNode[]
  tongue: string
  source: string
  sentences: { start: number; end: number; tagged: string }[]
  links: Link[]
  atoms: Atom[]
  lead: string
  tail: string
  label: boolean
  state: 'new' | 'asked' | 'done' | 'kept'
  wrap?: HTMLElement
  woven?: Woven
  /** The text nodes we wrote, for finding the sentence under the pointer. */
  written: { node: Text; start: number }[]
  undo: (() => void)[]
  line?: Line
  seen?: boolean
  reading?: boolean
}
type Options<Room> = {
  ignored: string
  css: string
  /** The language a text has to be translated from, or nothing when it is left alone here. */
  tongueOf: (text: string) => string | undefined
  /** Chinese lines wait behind a blur until they are pointed at. */
  blurred: () => boolean
  shape: () => Shape | undefined
  /** Sizes to try, one after another, for a line that has no room for English. */
  sizes: (element: Element) => number[]
  /** False for menus, sidebars and footers. */
  prose: (element: Element) => boolean
  allow: (element: Element, text: string) => boolean
  isLabel: (element: Element, text: string) => boolean
  isTight: (element: Element) => boolean
  measure: (element: Element) => Room
  fits: (before: Room, label: boolean) => boolean
  /** Text must not move while something is selected. */
  hold: () => boolean
  drawMark: (mark: Mark, text: string, parent: Element, block: Block) => Node
  ask: (request: Asked) => Promise<Answer>
  failed: (reason: string, tongue: string) => void
  changed: () => void
}
const inlineTag =
  /^(?:A|EM|SPAN|B|STRONG|I|SMALL|U|MARK|FONT|S|DEL|INS|ABBR|CITE|Q|CODE|KBD|SAMP|VAR|RUBY|RB|SUP|SUB|BDI|DFN|WBR|IMG|SVG)$/i
const held = /^(?:CODE|KBD|SAMP|VAR)$/i
const solid = /^(?:IMG|SVG|SUP|INPUT|VIDEO|CANVAS|PICTURE|BUTTON)$/i
const blockInside = 'p,div,ul,ol,li,h1,h2,h3,h4,h5,h6,table,section,article,blockquote,pre,br'
export function createForeign<Room>(options: Options<Room>) {
  let near: IntersectionObserver | undefined, watch: MutationObserver | undefined
  let owners = new Map<Element, Set<Block>>()
  let owned = new WeakMap<Node, Block>()
  let resets = new WeakMap<Element, number>()
  const queue = new Set<Block>()
  const dirty = new Set<Element>()
  let run = 0,
    busy = 0,
    timer = 0
  /** Why a language cannot be translated now. The others go on. */
  const missing = new Map<string, string>()
  /** Answers in a row without a single translated line. */
  let losses = 0
  const everything = () => Array.from(owners.values()).flatMap((set) => Array.from(set))

  function collect(root: Node) {
    const displays = new Map<Element, boolean>()
    const flows = (element: Element) => {
      if (!inlineTag.test(element.tagName)) return false
      let known = displays.get(element)
      if (known === undefined) {
        const { display, position, float } = getComputedStyle(element)
        known =
          /^(?:inline|ruby|contents)/.test(display) && !/absolute|fixed/.test(position) && float === 'none'
        if (/^inline-/.test(display)) known = false
        displays.set(element, known && !element.querySelector(blockInside))
      }
      return displays.get(element)!
    }
    const joins = (node: Node) =>
      node.nodeType === Node.TEXT_NODE ||
      node.nodeType === Node.COMMENT_NODE ||
      (node instanceof Element &&
        (flows(node) || solid.test(node.tagName)) &&
        !/^BUTTON$/.test(node.tagName) &&
        !node.hasAttribute('data-rw-part'))
    const outer = root instanceof Element ? root : root.parentElement
    if (!outer || outer.closest(options.ignored)) return
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT, {
      acceptNode: (node) =>
        node.nodeType === Node.TEXT_NODE
          ? NodeFilter.FILTER_ACCEPT
          : (node as Element).matches(options.ignored)
            ? NodeFilter.FILTER_REJECT
            : NodeFilter.FILTER_SKIP,
    })
    const texts: Text[] = root.nodeType === Node.TEXT_NODE ? [root as Text] : []
    for (let node = walker.nextNode(); node && texts.length < 14000; node = walker.nextNode())
      if (/\p{L}/u.test(node.nodeValue || '')) texts.push(node as Text)
    const visited = new WeakSet<Node>()
    for (const text of texts) {
      if (owned.has(text) || visited.has(text)) continue
      let top: ChildNode = text,
        parent = text.parentElement
      while (parent && flows(parent) && parent !== document.body) {
        top = parent
        parent = parent.parentElement
      }
      if (!parent) continue
      const nodes: ChildNode[] = [top]
      for (let next = top.previousSibling; next && joins(next); next = next.previousSibling)
        nodes.unshift(next)
      for (let next = top.nextSibling; next && joins(next); next = next.nextSibling) nodes.push(next)
      const block = read(parent, nodes)
      for (const node of nodes) {
        const inside = document.createTreeWalker(node, NodeFilter.SHOW_TEXT)
        for (let inner: Node | null = node; inner; inner = inside.nextNode()) visited.add(inner)
      }
      if (!block) continue
      for (const node of block.nodes) owned.set(node, block)
      owned.set(text, block)
      if (!owners.has(block.parent)) owners.set(block.parent, new Set())
      owners.get(block.parent)!.add(block)
      near?.unobserve(block.parent)
      near?.observe(block.parent)
    }
  }
  /** Reads one line of inline content into plain text, remembering what sits where in it. */
  function read(parent: Element, nodes: ChildNode[]): Block | undefined {
    const filled = (node: ChildNode) =>
      node.nodeType === Node.TEXT_NODE ? !!node.nodeValue?.trim() : node.nodeType === Node.ELEMENT_NODE
    // A heading or a menu entry is often one link or span and nothing else. Then the text changes inside it.
    for (let depth = 0; depth < 6; depth++) {
      const real = nodes.filter(filled)
      if (real.length !== 1 || !(real[0] instanceof Element)) break
      if (held.test(real[0].tagName) || solid.test(real[0].tagName) || real[0].matches(options.ignored))
        return
      parent = real[0]
      nodes = Array.from(parent.childNodes)
    }
    if (nodes.some((node) => owned.has(node)) || (resets.get(parent) || 0) > 5) return
    const keepsLines = /^(?:pre|break)/.test(getComputedStyle(parent).whiteSpace)
    let source = ''
    const links: Link[] = [],
      atoms: Atom[] = []
    const walk = (node: Node, inside: boolean) => {
      if (node.nodeType === Node.TEXT_NODE) {
        let text = (node.nodeValue || '').replace(/</g, '‹').replace(/>/g, '›')
        text = keepsLines ? text.replace(/[^\S\n]+/g, ' ') : text.replace(/\s+/g, ' ')
        source += /\s$/.test(source) || !source ? text.replace(/^ +/, '') : text
        return
      }
      if (!(node instanceof Element) || /^(?:RT|RP|SCRIPT|STYLE)$/i.test(node.tagName)) return
      const fixed = held.test(node.tagName) || node.matches('[translate="no"],.notranslate')
      if (
        !fixed &&
        (solid.test(node.tagName) || !node.textContent?.trim() || node.matches(options.ignored))
      ) {
        if (!inside) atoms.push({ element: node, at: source.length })
        return
      }
      const linked = node.matches('a,[role="button"],[role="link"],[onclick]')
      const strong = /^(?:B|STRONG)$/.test(node.tagName) && !node.querySelector('a,code')
      const start = source.length
      for (const child of node.childNodes) walk(child, inside || linked || strong || fixed)
      if (!inside && (linked || strong || fixed)) {
        const text = source.slice(start)
        const from = start + (text.length - text.trimStart().length),
          to = source.trimEnd().length
        if (to > from) links.push({ element: node, start: from, end: to, fixed, part: -1, id: 0 })
        else atoms.push({ element: node, at: start })
      }
    }
    const raw = nodes
      .map((node) => (node instanceof Element || node instanceof Text ? node.textContent : ''))
      .join('')
    for (const node of nodes) walk(node, false)
    source = source.trimEnd()
    if (!source || source.length > 6000) return
    const tongue = options.tongueOf(source)
    if (!tongue || !options.allow(parent, source)) return
    const sentences = splitSentences(source, tongue, links).map(({ start, end }, part) => {
      let tagged = '',
        cursor = start,
        id = 0
      for (const link of links) {
        if (link.start < start || link.end > end) continue
        link.part = part
        link.id = ++id
        tagged += source.slice(cursor, link.start) + `<a${id}>${source.slice(link.start, link.end)}</a${id}>`
        cursor = link.end
      }
      return { start, end, tagged: (tagged + source.slice(cursor, end)).trim() }
    })
    if (!sentences.length) return
    return {
      parent,
      nodes,
      tongue,
      source,
      sentences,
      links,
      atoms,
      lead: /^\s/.test(raw) ? ' ' : '',
      tail: /\s$/.test(raw) ? ' ' : '',
      label: options.isLabel(parent, source),
      state: 'new',
      written: [],
      undo: [],
    }
  }
  const quietly = (work: () => void) => {
    const waiting = watch?.takeRecords()
    if (waiting?.length) notice(waiting)
    work()
    watch?.takeRecords()
  }
  /** Moves nodes into a hidden box in the same place, where the site can still find and update them. */
  function cover(home: Element, nodes: ChildNode[]) {
    const box = document.createElement('span')
    box.setAttribute('data-rw-original', '')
    box.style.cssText = 'display:none!important'
    if (nodes[0]?.parentNode === home) home.insertBefore(box, nodes[0])
    else home.prepend(box)
    box.append(...nodes)
    return box
  }
  function lift(element: Element, block: Block) {
    const spot = document.createComment('')
    element.replaceWith(spot)
    block.undo.push(() => (spot.isConnected || spot.parentNode ? spot.replaceWith(element) : undefined))
    return element
  }
  function draw(block: Block, woven: Woven, size = 1) {
    const { parent, nodes } = block
    if (!nodes.length || nodes.some((node) => node.parentNode !== parent)) return false
    const wrap = document.createElement('span')
    wrap.dataset.rwPart = ''
    wrap.setAttribute(foreignMark, block.tongue)
    wrap.lang = /[\u3400-\u9fff]/.test(woven.text) ? 'zh-CN' : 'en'
    wrap.dir = 'ltr'
    wrap.style.cssText = options.css + (size < 1 ? `font-size:${size}em!important;` : '')
    // Some sites pull Chinese characters together, which would run English letters into each other.
    if (Number.parseFloat(getComputedStyle(parent).letterSpacing) < 0)
      wrap.style.setProperty('letter-spacing', 'normal', 'important')
    parent.insertBefore(wrap, nodes[0])
    const box = cover(wrap, nodes)
    block.wrap = wrap
    block.woven = woven
    block.written = []
    const write = (home: Node, start: number, end: number) => {
      const add = (from: number, to: number) => {
        if (to <= from) return
        const node = document.createTextNode(woven.text.slice(from, to))
        block.written.push({ node, start: from })
        return node
      }
      let cursor = start
      for (const mark of woven.marks) {
        if (mark.start < start || mark.end > end) continue
        const before = add(cursor, mark.start)
        if (before) home.appendChild(before)
        const drawn = options.drawMark(mark, woven.text.slice(mark.start, mark.end), parent, block)
        const inner = drawn.nodeType === Node.TEXT_NODE ? drawn : drawn.firstChild
        if (inner) block.written.push({ node: inner as Text, start: mark.start })
        home.appendChild(drawn)
        cursor = mark.end
      }
      const rest = add(cursor, end)
      if (rest) home.appendChild(rest)
    }
    const fill = (link: Link, start: number, end: number) => {
      const element = lift(link.element, block)
      if (!link.fixed) {
        const icons = Array.from(element.children).filter((child) =>
          /^(?:IMG|SVG|PICTURE)$/i.test(child.tagName),
        )
        const inner = cover(element, Array.from(element.childNodes))
        const first = icons.filter(
          (icon) => !icon.previousSibling || !icon.previousSibling.textContent?.trim(),
        )
        for (const icon of first) element.insertBefore(lift(icon, block), inner)
        write(element, start, end)
        for (const icon of icons) if (!first.includes(icon)) element.append(lift(icon, block))
        const drawn = Array.from(element.childNodes).filter(
          (node) => node !== inner && !icons.includes(node as Element),
        )
        block.undo.push(() => {
          for (const node of drawn) node.remove()
          inner.replaceWith(...inner.childNodes)
        })
      }
      return element
    }
    wrap.append(block.lead)
    let start = 0
    const atoms = [...block.atoms]
    while (atoms[0]?.at === 0) wrap.append(lift(atoms.shift()!.element, block))
    for (const [index, part] of woven.parts.entries()) {
      const mine = block.links.filter((link) => link.part === index)
      const found = woven.links.filter((link) => link.part === index)
      const lost = mine.filter((link) => !found.some(({ id }) => id === link.id))
      // The translator dropped the only link of a sentence: the sentence becomes the link.
      const only =
        lost.length === 1 && !found.length && !lost[0].fixed && lost[0].element.matches('a')
          ? lost.pop()
          : undefined
      let cursor = start
      const gap = woven.text.slice(start, part.end).match(/^\s+/)?.[0].length || 0
      if (only) {
        write(wrap, start, start + gap)
        wrap.append(fill(only, start + gap, part.end))
        cursor = part.end
      }
      for (const { id, start: from, end: to } of found) {
        const link = mine.find((item) => item.id === id)
        if (!link || from < cursor) continue
        write(wrap, cursor, from)
        wrap.append(fill(link, from, to))
        cursor = to
      }
      write(wrap, cursor, part.end)
      for (const link of lost)
        if (link.fixed || link.element.matches('a')) wrap.append(' (', lift(link.element, block), ')')
      const last = index === woven.parts.length - 1
      while (atoms.length && (last || atoms[0].at <= block.sentences[index].end))
        wrap.append(lift(atoms.shift()!.element, block))
      start = part.end
    }
    if (options.shape() === 'pair' && !block.label && !options.isTight(parent)) {
      const chinese = woven.parts.map((part) => part.chinese).join('')
      if (chinese && chinese !== woven.text) {
        const line = document.createElement('span')
        line.setAttribute('data-rw-translation', '')
        line.lang = 'zh-CN'
        line.style.cssText = lineFor(parent)
        line.textContent = chinese
        if (options.blurred()) veil(line)
        wrap.append(line)
      }
    }
    wrap.append(block.tail)
    block.undo.push(() => {
      if (box.parentNode === wrap && wrap.parentNode) wrap.replaceWith(...box.childNodes)
    })
    block.line = { source: block.source, text: woven.text, marks: woven.marks, reason: '', protected: false }
    return true
  }
  function restore(block: Block) {
    // Inner changes were made last, so they are undone first; the outer box goes at the end.
    const steps = block.undo.splice(0)
    const last = steps.pop()
    for (const step of steps.reverse()) step()
    last?.()
    block.wrap = block.line = block.woven = undefined
    block.written = []
  }
  function forget(block: Block, put = true) {
    if (put && block.wrap?.isConnected) quietly(() => restore(block))
    queue.delete(block)
    for (const node of block.nodes) owned.delete(node)
    const set = owners.get(block.parent)
    set?.delete(block)
    if (!set?.size) {
      owners.delete(block.parent)
      near?.unobserve(block.parent)
    }
  }
  function place(block: Block, woven: Woven) {
    const tight = block.label || options.isTight(block.parent)
    const attempt = (next: Woven, size = 1) => {
      const before = tight ? options.measure(block.parent) : undefined
      let drawn = false
      quietly(() => {
        drawn = draw(block, next, size)
        if (drawn && before && !options.fits(before, block.label)) {
          restore(block)
          drawn = false
        }
      })
      return drawn
    }
    const fallback = woven.short && woven.short !== woven.text ? woven.short : ''
    const done =
      attempt(woven) ||
      (tight && options.sizes(block.parent).some((size) => attempt(woven, size))) ||
      (!!fallback &&
        attempt({
          text: fallback,
          marks: [],
          links: [],
          parts: [{ end: fallback.length, english: woven.parts[0].english, chinese: fallback }],
        }))
    block.state = done ? 'done' : 'kept'
  }
  function notice(records: MutationRecord[]) {
    for (const { target, addedNodes, type } of records) {
      const element = target instanceof Element ? target : target.parentElement
      if (!element || element.closest('rw-assistant')) continue
      const wrap = element.closest(`[${foreignMark}]`)
      const block = wrap && everything().find((item) => item.wrap === wrap)
      if (block) {
        // The site changed its own text, which we keep hidden. Show it again and start over.
        resets.set(block.parent, (resets.get(block.parent) || 0) + 1)
        const home = block.parent
        forget(block)
        dirty.add(home)
      } else if (type === 'characterData' || addedNodes.length) {
        const known = owned.get(target)
        if (known) forget(known)
        for (const waiting of owners.get(element) || []) if (!waiting.wrap) forget(waiting)
        dirty.add(element)
      }
    }
    if (dirty.size && !timer)
      timer = window.setTimeout(() => {
        timer = 0
        for (const block of everything())
          if (
            !block.parent.isConnected ||
            (block.wrap ? !block.wrap.isConnected : block.nodes.some((node) => !node.isConnected))
          )
            forget(block, false)
        const roots = Array.from(dirty).filter((element) => element.isConnected)
        dirty.clear()
        for (const element of roots)
          if (!roots.some((other) => other !== element && other.contains(element))) collect(element)
      }, 260)
  }
  async function next() {
    const current = run,
      shape = options.shape()
    if (busy >= 2 || !near || !shape) return
    const far = (block: Block) => {
      const { top, bottom } = block.parent.getBoundingClientRect()
      return bottom < 0 ? 9000 - bottom : Math.max(0, top)
    }
    const waiting = Array.from(queue)
      .filter((block) => block.parent.isConnected && block.state === 'new' && !missing.has(block.tongue))
      .map((block) => ({ block, at: far(block) }))
      .sort((first, second) => first.at - second.at)
      .map(({ block }) => block)
    if (!waiting.length) return
    const { tongue } = waiting[0]
    const chosen: Block[] = []
    let load = 0
    for (const block of waiting) {
      if (block.tongue !== tongue || load + block.sentences.length > 12) continue
      chosen.push(block)
      load += block.sentences.length
    }
    if (!chosen.length) chosen.push(waiting[0])
    for (const block of chosen) {
      block.state = 'asked'
      queue.delete(block)
    }
    busy++
    options.changed()
    try {
      const answer = await options.ask(requestFor(chosen, shape))
      if (current !== run) return
      if (answer.missing) {
        missing.set(tongue, answer.missing)
        for (const block of chosen) block.state = 'new'
        options.failed(answer.missing, tongue)
        return
      }
      if (answer.failed) {
        // One odd sentence must not stop the page, but a page where nothing works has to say so.
        for (const block of chosen) block.state = 'new'
        const more = Array.from(queue).some((block) => block.tongue === tongue && block.state === 'new')
        if (++losses >= 2 || (!more && busy <= 1)) {
          missing.set(tongue, answer.failed)
          options.failed(answer.failed, tongue)
        }
        return
      }
      losses = 0
      while (options.hold()) {
        await new Promise((resolve) => setTimeout(resolve, 200))
        if (current !== run) return
      }
      for (const [index, block] of chosen.entries()) {
        const woven = answer.items?.[index]
        if (block.state !== 'asked' || !owners.get(block.parent)?.has(block)) continue
        if (!woven || woven.text === block.source) block.state = 'kept'
        else place(block, woven)
      }
    } catch (error) {
      if (current === run) {
        const reason = error instanceof Error ? error.message : '没有译出来'
        missing.set(tongue, reason)
        for (const block of chosen) block.state = 'new'
        options.failed(reason, tongue)
      }
    } finally {
      if (current === run) {
        busy--
        options.changed()
        void next()
      }
    }
  }
  const requestFor = (blocks: Block[], shape: Shape): Asked => ({
    from: blocks[0].tongue,
    shape,
    items: blocks.map((block) => ({
      label: block.label,
      parts: block.sentences.map((sentence) => sentence.tagged),
      gaps: block.sentences.map(({ start, end }) =>
        /\n\s*$/.test(block.source.slice(start, end)) ? '\n' : '',
      ),
    })),
  })
  function start() {
    stop()
    near = new IntersectionObserver(
      (events) => {
        for (const { target, isIntersecting } of events)
          for (const block of owners.get(target) || [])
            if (isIntersecting && block.state === 'new') queue.add(block)
            else if (!isIntersecting) queue.delete(block)
        void next()
        void next()
      },
      { rootMargin: '30% 0px 120% 0px' },
    )
    watch = new MutationObserver(notice)
    watch.observe(document.body, { childList: true, characterData: true, subtree: true })
    collect(document.body)
  }
  function stop() {
    run++
    near?.disconnect()
    watch?.disconnect()
    near = watch = undefined
    clearTimeout(timer)
    timer = busy = 0
    missing.clear()
    losses = 0
    queue.clear()
    dirty.clear()
    for (const block of everything()) if (block.wrap) restore(block)
    owners = new Map()
    owned = new WeakMap()
    resets = new WeakMap()
  }
  return {
    start,
    stop,
    placed: () => everything().filter((block) => block.wrap?.isConnected),
    busy: () => busy > 0,
    missing: (tongue: string) => missing.get(tongue) || '',
    found: () => owners.size > 0,
    blockOf: (element: Element) => {
      const wrap = element.closest(`[${foreignMark}]`)
      return wrap ? everything().find((block) => block.wrap === wrap) : undefined
    },
    /** Tries again after a translation pack was installed. */
    retry() {
      if (!missing.size || !near) return
      missing.clear()
      losses = 0
      for (const parent of owners.keys()) {
        near.unobserve(parent)
        near.observe(parent)
      }
    },
    /** Translates the whole article for the reader, top to bottom. */
    async whole(progress: (done: number, all: number) => void) {
      const shape = options.shape()
      const all = everything().filter((block) => options.prose(block.parent) && block.source.length > 1)
      const article = all.filter((block) => block.parent.closest('article,main,[role="main"]'))
      const list = (article.length > 2 ? article : all)
        .sort((first, second) =>
          first.parent.compareDocumentPosition(second.parent) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1,
        )
        .slice(0, 400)
      const current = run
      const output: string[] = []
      for (let index = 0; index < list.length && shape && current === run; index += 4) {
        progress(index, list.length)
        const group = list.slice(index, index + 4)
        const need = group.filter((block) => !block.woven)
        const answer = need.length ? await options.ask(requestFor(need, 'pair')) : { items: [] }
        if (answer.missing) throw Error('还没有这种语言的翻译包')
        if (answer.failed) throw Error(answer.failed)
        for (const block of group) {
          const parts = (block.woven || answer.items?.[need.indexOf(block)])?.parts || []
          const text = parts
            .map((part) => (shape === 'mixed' && part.chinese ? part.chinese : part.english + ' '))
            .join('')
            .trim()
          if (text) output.push(text)
        }
      }
      return output
    },
  }
}
