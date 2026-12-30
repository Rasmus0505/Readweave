// The other language under every paragraph. The page's own text is never touched, only followed by a line of ours.
export type Language = 'zh' | 'en'
export const pairMark = 'data-rw-translation'
/** A second language stands a little back from the page's own text and never competes with it. */
export const lineCSS =
  'all:unset!important;display:block!important;margin:.25em 0 .1em!important;padding-left:.65em!important;border-left:2px solid color-mix(in srgb,currentColor 22%,transparent)!important;opacity:.82!important;font-size:.94em!important;font-weight:400!important;line-height:1.65!important;text-align:start!important;white-space:normal!important;'
/** The translation of a heading is a reading aid and need not be as loud as the heading. */
export const lineFor = (parent: Element) =>
  lineCSS + (parent.closest('h1,h2,h3') ? 'font-size:max(.55em,15px)!important;' : '')
/** Keeps a line unreadable until the pointer rests on it. */
export function veil(line: HTMLElement, still = () => true) {
  const set = (on: boolean) => line.style.setProperty('filter', on ? 'blur(5px)' : 'none', 'important')
  set(true)
  line.onmouseenter = () => set(false)
  line.onmouseleave = () => set(still())
}
const blockSelector = 'p,li,h1,h2,h3,h4,h5,h6,blockquote,figcaption,dd,dt,td,div,section,article'
const aside =
  'nav,button,label,footer,form,menu,[role="navigation"],[role="menu"],[role="toolbar"],[role="button"],[role="tab"]'
/** Which language a text should be translated into, or nothing when it needs no translation. */
export function otherLanguage(text: string, short = false): Language | undefined {
  const chinese = text.match(/[\u3400-\u9fff]/g)?.length || 0,
    english = text.match(/[a-z]+(?:['’-][a-z]+)*/gi)?.length || 0
  if (/[\u3040-\u30ff\uac00-\ud7af]/.test(text)) return
  if (chinese > english * 0.8) return chinese >= (short ? 2 : 6) ? 'en' : undefined
  return english >= (short ? 1 : 3) ? 'zh' : undefined
}
type Options = {
  ignored: string
  translate: (text: string, to: Language) => Promise<string>
  /** Text in a third language is handled elsewhere. */
  foreign: (text: string) => boolean
  blurred: () => boolean
  failed: (error: unknown) => void
  changed: () => void
}
type Block = { source: string; line?: HTMLElement; tries: number }
export function createPairing({ ignored, translate, foreign, blurred, failed, changed }: Options) {
  let blocks = new Map<Element, Block>()
  const queue = new Set<Element>()
  let near: IntersectionObserver | undefined,
    watch: MutationObserver | undefined,
    timer = 0,
    busy = 0,
    run = 0
  /** Text of a block without scripts, footnote marks and our own lines. */
  function textOf(element: Element) {
    let text = ''
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT)
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const skip = node.parentElement?.closest(`${ignored},sup,[${pairMark}]`)
      if (!skip || !element.contains(skip)) text += node.nodeValue
    }
    return text.replace(/\s+/g, ' ').trim()
  }
  function isLeaf(element: Element) {
    if (!/^(?:DIV|SECTION|ARTICLE)$/.test(element.tagName)) return !element.querySelector(blockSelector)
    return !element.querySelector(blockSelector) && !/flex|grid/.test(getComputedStyle(element).display)
  }
  function collect(root: Element) {
    const found = root.matches(blockSelector) ? [root] : []
    found.push(...root.querySelectorAll(blockSelector))
    for (const element of found) {
      if (blocks.size >= 4000) return
      if (element.closest(ignored) || element.closest(aside) || !isLeaf(element)) continue
      const source = textOf(element),
        known = blocks.get(element)
      if (known && (known.source === source || known.tries > 3)) {
        if (!known.line || known.line.isConnected || known.tries > 3) continue
      }
      if (source.length > 6000 || !otherLanguage(source) || foreign(source)) continue
      known?.line?.remove()
      blocks.set(element, { source, tries: (known?.tries || 0) + 1 })
      near?.unobserve(element)
      near?.observe(element)
    }
  }
  const spill = (element: Element) => {
    const boxes: [Element, number][] = []
    // The page itself always grows and scrolls, so only the boxes inside it are measured.
    for (
      let box: Element | null = element;
      box && box !== document.body && boxes.length < 5;
      box = box.parentElement
    )
      if (!/auto|scroll/.test(getComputedStyle(box).overflowY))
        boxes.push([box, box.scrollHeight - box.clientHeight])
    return boxes
  }
  function place(element: Element, block: Block, text: string, to: Language) {
    const before = spill(element)
    const line = document.createElement('span')
    line.setAttribute(pairMark, '')
    line.lang = to === 'zh' ? 'zh-CN' : 'en'
    line.style.cssText = lineFor(element)
    line.textContent = text
    if (blurred()) hide(line)
    element.append(line)
    // A box with a fixed height would cut the line off or push it over its neighbours.
    if (before.some(([box, rest]) => box.scrollHeight - box.clientHeight > Math.max(2, rest + 2))) {
      line.remove()
      return
    }
    block.line = line
    changed()
  }
  const hide = (line: HTMLElement) => veil(line, blurred)
  async function next() {
    const current = run
    if (busy >= 2 || !near) return
    const waiting = Array.from(queue).filter((element) => element.isConnected)
    if (!waiting.length) return
    // What is on the screen comes first, then what follows it.
    const far = (element: Element) => {
      const { top, bottom } = element.getBoundingClientRect()
      return bottom < 0 ? 9000 - bottom : Math.max(0, top)
    }
    const element = waiting.map((item) => ({ item, at: far(item) })).sort((a, b) => a.at - b.at)[0].item
    queue.delete(element)
    const block = blocks.get(element)
    if (!block || block.line) return next()
    busy++
    let stopped = false
    try {
      const to = otherLanguage(block.source)!
      const text = await translate(block.source, to)
      if (current === run && blocks.get(element) === block && element.isConnected && text !== block.source)
        place(element, block, text, to)
    } catch (error) {
      if (current === run) {
        stopped = true
        queue.clear()
        failed(error)
      }
    } finally {
      if (current === run) {
        busy--
        if (!stopped) void next()
      }
    }
  }
  function start() {
    stop()
    near = new IntersectionObserver(
      (events) => {
        for (const { target, isIntersecting } of events)
          if (isIntersecting && !blocks.get(target)?.line) queue.add(target)
          else queue.delete(target)
        void next()
        void next()
      },
      { rootMargin: '20% 0px 90% 0px' },
    )
    const dirty = new Set<Element>()
    watch = new MutationObserver((records) => {
      for (const { target, addedNodes } of records) {
        if (addedNodes.length === 1 && (addedNodes[0] as Element).hasAttribute?.(pairMark)) continue
        const element = target instanceof Element ? target : target.parentElement
        if (element && !element.closest(`[${pairMark}],rw-assistant`))
          dirty.add(element.closest('p,li,h1,h2,h3,h4,h5,h6,td') || element)
      }
      if (dirty.size && !timer)
        timer = window.setTimeout(() => {
          timer = 0
          for (const element of dirty) if (element.isConnected) collect(element)
          dirty.clear()
        }, 500)
    })
    watch.observe(document.body, { childList: true, characterData: true, subtree: true })
    collect(document.body)
  }
  function stop() {
    run++
    near?.disconnect()
    watch?.disconnect()
    clearTimeout(timer)
    near = watch = undefined
    timer = busy = 0
    queue.clear()
    for (const { line } of blocks.values()) line?.remove()
    blocks = new Map()
  }
  return {
    start,
    stop,
    count: () => Array.from(blocks.values()).filter(({ line }) => line?.isConnected).length,
    restyle() {
      for (const { line } of blocks.values()) {
        if (!line) continue
        if (blurred()) hide(line)
        else {
          line.onmouseenter = line.onmouseleave = null
          line.style.removeProperty('filter')
        }
      }
    },
    sourceOf(line: Element) {
      for (const block of blocks.values()) if (block.line === line) return block.source
    },
  }
}
