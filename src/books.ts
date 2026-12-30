import { strFromU8, unzipSync } from 'fflate'

const limit = 400_000
/** Paragraphs of a web page or a book chapter, one per line. */
export function htmlText(source: string) {
  const page = new DOMParser().parseFromString(source, 'text/html')
  for (const element of page.querySelectorAll('script,style,noscript,nav,svg,rt,rp,template'))
    element.remove()
  const blocks = 'p,li,h1,h2,h3,h4,h5,h6,blockquote,figcaption,dd,dt,pre,td,div,section,article'
  for (const element of page.querySelectorAll(blocks)) element.after('\n\n')
  for (const element of page.querySelectorAll('br')) element.replaceWith('\n')
  return (page.body.textContent || '')
    .split(/\n\s*\n|\n/)
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .join('\n')
}
const resolve = (base: string, path: string) => {
  const parts = base.split('/').slice(0, -1)
  for (const part of decodeURIComponent(path.split('#')[0]).split('/'))
    if (part === '..') parts.pop()
    else if (part !== '.') parts.push(part)
  return parts.join('/')
}
export function bookText(bytes: Uint8Array) {
  let size = 0
  const files = unzipSync(bytes, {
    filter({ name, originalSize }) {
      if (!/\.(?:xhtml|html?|opf|xml)$/i.test(name)) return false
      size += originalSize
      if (size > 60e6) throw Error('这本书太大了')
      return true
    },
  })
  const read = (name: string) => (files[name] ? strFromU8(files[name]) : '')
  const xml = (text: string) => new DOMParser().parseFromString(text, 'application/xml')
  if (files['META-INF/encryption.xml'] && files['META-INF/rights.xml'])
    throw Error('这本书有版权保护，打不开')
  const root = xml(read('META-INF/container.xml')).querySelector('rootfile')?.getAttribute('full-path') || ''
  const book = xml(read(root))
  const items = new Map(
    Array.from(book.getElementsByTagName('*'))
      .filter((element) => element.localName === 'item')
      .map((element) => [element.getAttribute('id'), element.getAttribute('href') || '']),
  )
  const chapters = Array.from(book.getElementsByTagName('*'))
    .filter((element) => element.localName === 'itemref')
    .map((element) => items.get(element.getAttribute('idref')))
    .filter((href): href is string => !!href)
  if (!chapters.length) throw Error('没有认出这本电子书的章节')
  let text = ''
  for (const href of chapters) {
    text += htmlText(read(resolve(root, href))) + '\n'
    if (text.length > limit) break
  }
  const title = Array.from(book.getElementsByTagName('*')).find((element) => element.localName === 'title')
  return { title: title?.textContent?.trim() || '', text }
}
type Piece = { str?: string; transform?: number[]; height?: number; width?: number; hasEOL?: boolean }
/** Joins the loose pieces of a PDF page into lines and paragraphs. */
export function pageText(pieces: Piece[]) {
  const lines: { text: string; y: number; size: number; left: number; right: number }[] = []
  for (const { str = '', transform = [], height = 0, width = 0 } of pieces) {
    if (!str) continue
    const [, , , , left = 0, y = 0] = transform
    const line = lines.at(-1)
    if (line && Math.abs(line.y - y) < Math.max(2, line.size * 0.45) && left >= line.left) {
      const gap = left - line.right > line.size * 0.18 && /[\w,.;:)]$/.test(line.text) && /^[\w(]/.test(str)
      line.text += (gap ? ' ' : '') + str
      line.right = left + width
      line.size = Math.max(line.size, height)
    } else if (str.trim()) lines.push({ text: str, y, size: height || 10, left, right: left + width })
  }
  const edge = Math.max(0, ...lines.map((line) => line.right))
  let output = ''
  for (const [index, line] of lines.entries()) {
    const text = line.text.replace(/\s+/g, ' ').trim(),
      last = lines[index - 1]
    if (!last) {
      output = text
      continue
    }
    const step = last.y - line.y
    const fresh =
      step > Math.max(last.size, line.size) * 1.9 ||
      step < 0 ||
      Math.abs(last.size - line.size) > 1.5 ||
      (last.right < edge * 0.86 && /[.!?。！？:：”"]$/.test(output))
    if (fresh) output += '\n' + text
    else if (/[a-z]-$/i.test(output) && /^[a-z]/.test(text)) output = output.slice(0, -1) + text
    else
      output += (/[\u3400-\u9fff，。、；：]$/.test(output) && /^[\u3400-\u9fff]/.test(text) ? '' : ' ') + text
  }
  return output
}
export async function pdfText(bytes: Uint8Array) {
  const base = chrome.runtime.getURL('pdf/')
  const reader = await import(/* @vite-ignore */ base + 'pdf.mjs')
  reader.GlobalWorkerOptions.workerSrc = base + 'pdf.worker.mjs'
  let file
  try {
    file = await reader.getDocument({
      data: bytes,
      cMapUrl: base + 'cmaps/',
      cMapPacked: true,
      isEvalSupported: false,
      useWasm: false,
      disableFontFace: true,
    }).promise
  } catch (error) {
    throw Error(
      (error as Error)?.name === 'PasswordException'
        ? '这个 PDF 有密码，打不开'
        : '这个 PDF 打不开，可能已损坏',
    )
  }
  const pages: string[] = []
  let length = 0
  for (let index = 1; index <= file.numPages && length < limit; index++) {
    const content = await (await file.getPage(index)).getTextContent()
    const text = pageText(content.items)
    length += text.length
    // A sentence that runs over the page break stays in one piece.
    const last = pages.at(-1)
    if (last && !/[.!?。！？:：”"]$/.test(last) && /^[a-z\u3400-\u9fff]/.test(text))
      pages[pages.length - 1] = last + (/[\u3400-\u9fff]$/.test(last) ? '' : ' ') + text
    else pages.push(text)
  }
  void file.loadingTask?.destroy?.()
  const text = pages.join('\n')
  if (text.replace(/\s/g, '').length < 20) throw Error('这个 PDF 是扫描的图片，里面没有文字')
  return text
}
export const shorten = (text: string) =>
  text.length > limit
    ? { text: text.slice(0, text.lastIndexOf('\n', limit) + 1 || limit), cut: true }
    : { text, cut: false }
