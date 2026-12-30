import { bookText, htmlText, pdfText, shorten } from './books.ts'
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate'
import { dayKey, type Data, type Lesson } from './model.ts'

export function csvRows(source: string, delimiter = ',') {
  const text = source.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n')
  const rows: string[][] = []
  let cell = '',
    line: string[] = [],
    quoted = false
  for (let index = 0; index < text.length; index++) {
    const char = text[index]
    if (char === '"' && quoted && text[index + 1] === '"') {
      cell += '"'
      index++
    } else if (char === '"' && (!cell || quoted)) quoted = !quoted
    else if (!quoted && (char === delimiter || char === '\n')) {
      line.push(cell)
      cell = ''
      if (char === '\n') {
        if (line.some((value) => value.trim())) rows.push(line)
        line = []
      }
    } else cell += char
  }
  if (quoted) throw Error('表格中存在未闭合的引号')
  if (cell || line.length) rows.push([...line, cell])
  return rows
}
function safeCell(value: string) {
  return /^[\t\r\n ]*[=+@-]/.test(value) ? "'" + value : value
}
export function writeCSV(rows: string[][]) {
  return (
    '\uFEFF' +
    rows.map((row) => row.map((cell) => `"${safeCell(cell).replace(/"/g, '""')}"`).join(',')).join('\r\n')
  )
}
function xml(value: string) {
  return value
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
}
export function workbook(rows: string[][]) {
  const header = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
  const doc = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
  const schema = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'
  const links = 'http://schemas.openxmlformats.org/package/2006/relationships'
  const rel = (type: string, target: string) =>
    `<Relationships xmlns="${links}"><Relationship Id="rId1" Type="${doc}/${type}" Target="${target}"/></Relationships>`
  const body = rows
    .map(
      (row, index) =>
        `<row r="${index + 1}">${row.map((cell, column) => `<c r="${String.fromCharCode(65 + column)}${index + 1}" t="inlineStr"><is><t xml:space="preserve">${xml(cell)}</t></is></c>`).join('')}</row>`,
    )
    .join('')
  const files: Record<string, string> = {
    '[Content_Types].xml':
      '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>',
    '_rels/.rels': rel('officeDocument', 'xl/workbook.xml'),
    'xl/workbook.xml': `<workbook xmlns="${schema}" xmlns:r="${doc}"><sheets><sheet name="Readweave" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': rel('worksheet', 'worksheets/sheet1.xml'),
    'xl/worksheets/sheet1.xml': `<worksheet xmlns="${schema}"><cols><col min="1" max="6" width="30" customWidth="1"/></cols><sheetData>${body}</sheetData></worksheet>`,
  }
  return zipSync(
    Object.fromEntries(Object.entries(files).map(([path, content]) => [path, strToU8(header + content)])),
  )
}
function readSheet(bytes: Uint8Array) {
  let size = 0
  const files = unzipSync(bytes, {
    filter: (info) => {
      if (!/^xl\/(?:sharedStrings|worksheets\/sheet1)\.xml$/.test(info.name)) return false
      size += info.originalSize
      if (size > 36e6) throw Error('工作表展开后过大，请拆分文件')
      return true
    },
  })
  function parse(path: string) {
    const xml = strFromU8(files[path])
    if (/<!DOCTYPE|<!ENTITY/i.test(xml)) throw Error('工作表包含不支持的声明')
    const dom = new DOMParser().parseFromString(xml, 'application/xml')
    if (dom.querySelector('parsererror')) throw Error('工作表不是有效的 XML')
    return dom
  }
  const shared = files['xl/sharedStrings.xml']
    ? Array.from(parse('xl/sharedStrings.xml').querySelectorAll('si'), (item) => item.textContent || '')
    : []
  if (!files['xl/worksheets/sheet1.xml']) throw Error('未找到第一个工作表，请另存为 CSV')
  return Array.from(parse('xl/worksheets/sheet1.xml').querySelectorAll('row'), (row) => {
    const fields = ['', '', '', '', '', '']
    for (const cell of row.querySelectorAll('c')) {
      const ref = cell.getAttribute('r') || ''
      if (!/^[A-F]\d+$/.test(ref)) continue
      const raw = cell.querySelector('v')?.textContent || ''
      fields[ref.charCodeAt(0) - 65] =
        cell.getAttribute('t') === 's'
          ? shared[Number(raw)] || ''
          : cell.querySelector('is')?.textContent || raw
    }
    return fields
  })
}
export function exportData(data: Data, kind: string) {
  const cards = Object.values(data.cards).filter((card) => card.saved)
  const rows = [
    ['word', 'meaning', 'example', 'note', 'kind', 'sense'],
    ...cards.map((card) => [card.word, card.meaning, card.text, card.note, card.kind, card.sense]),
  ]
  let content: BlobPart
  if (kind === 'json') content = JSON.stringify(data, null, 2)
  else if (kind === 'xlsx') content = workbook(rows) as BlobPart
  else if (kind === 'tsv')
    content =
      '#separator:tab\n#html:false\n' +
      cards
        .map((card) =>
          [card.word, card.meaning, card.text, card.note, card.kind, card.sense]
            .map((cell) => safeCell(cell.replace(/[\n\t\r]+/g, ' ')))
            .join('\t'),
        )
        .join('\n')
  else content = writeCSV(rows)
  saveFile(content, `Readweave-${dayKey()}`, kind)
}
export function saveFile(content: BlobPart, name: string, ext: string) {
  const url = URL.createObjectURL(new Blob([content], { type: 'application/octet-stream' })),
    link = document.createElement('a')
  link.href = url
  link.download = `${
    name
      .replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ')
      .trim()
      .slice(0, 80) || 'Readweave'
  }.${ext}`
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 30000)
}
export function lessonMarkdown(lesson: Lesson) {
  const body = lesson.paragraphs.flatMap((text, index) => {
    const note = lesson.notes[index]?.trim()
    return note ? [text, note.replace(/^/gm, '> ')] : [text]
  })
  return [`# ${lesson.title}`, `来源：${lesson.site}`, ...body].join('\n\n') + '\n'
}
export function paragraphsOf(text: string) {
  const clean = text.replace(/\r\n?/g, '\n').trim()
  const lines = clean.split('\n').map((line) => line.trim())
  const broken = lines.filter(
    (line, index) => line && lines[index + 1] && line.length > 40 && !/[.!?。！？:：…"”’)）]$/.test(line),
  ).length
  // Text copied from a PDF or an email breaks every line. Blank lines then mark the real paragraphs.
  if (broken < 3 || broken < lines.filter(Boolean).length * 0.4) return lines.filter(Boolean)
  return clean
    .split(/\n\s*\n/)
    .map((block) =>
      block
        .replace(/([A-Za-z])-\n\s*(?=[a-z])/g, '$1')
        .replace(/([\u3400-\u9fff，。、；：])\s*\n\s*(?=[\u3400-\u9fff])/g, '$1')
        .replace(/\s*\n\s*/g, ' ')
        .trim(),
    )
    .filter(Boolean)
}
export function subtitleText(source: string) {
  const spoken = source
    .replace(/^\uFEFF/, '')
    .replace(/\r\n?/g, '\n')
    .split(/\n{2,}/)
    .flatMap((block) => {
      const lines = block.split('\n')
      const time = lines.findIndex((line) => line.includes('-->'))
      // Headers, style blocks and notes carry no timing and are not speech.
      return time < 0 ? [] : [lines.slice(time + 1).join(' ')]
    })
    .map((text) =>
      text
        .replace(/<[^>]+>|\{\\[^}]*\}/g, '')
        .replace(/\s+/g, ' ')
        .trim(),
    )
    .filter(Boolean)
  const paragraphs = ['']
  for (const text of spoken) {
    const last = paragraphs.length - 1
    paragraphs[last] = (paragraphs[last] + ' ' + text).trim()
    if (/[.!?。！？…"”]$/.test(text) && paragraphs[last].length > 160) paragraphs.push('')
    else if (paragraphs[last].length > 600) paragraphs.push('')
  }
  return paragraphs.filter(Boolean).join('\n')
}
export async function lessonFile(file: File) {
  const name = file.name.replace(/\.[^.]+$/, '')
  if (/\.(?:pdf|epub)$/i.test(file.name)) {
    if (file.size > 60e6) throw Error('文件超过 60 MB，请拆开再导入')
    const bytes = new Uint8Array(await file.arrayBuffer())
    const book = /pdf$/i.test(file.name) ? { title: '', text: await pdfText(bytes) } : bookText(bytes)
    if (!book.text.trim()) throw Error('文件里没有可以阅读的文字')
    return { title: book.title || name, ...shorten(book.text.trim()) }
  }
  if (file.size > 4e6) throw Error('文件超过 4 MB，请拆开再导入')
  const source = (await file.text()).replace(/^\uFEFF/, '')
  if (source.includes('\u0000')) throw Error('这不是文本文件')
  const ext = file.name.toLowerCase().split('.').pop()
  const text =
    ext === 'srt' || ext === 'vtt'
      ? subtitleText(source)
      : ext === 'md' || ext === 'markdown'
        ? source
            .replace(/^---\n[\s\S]*?\n---\n/, '')
            .replace(/```[\s\S]*?```/g, '')
            .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
            .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
            .replace(/^\s{0,3}(?:#{1,6}|>|[-*+]|\d+\.)\s+/gm, '')
            .replace(/(\*\*|__|`)(.+?)\1/g, '$2')
        : ext === 'html' || ext === 'htm'
          ? htmlText(source)
          : source
  if (!text.trim()) throw Error('文件里没有可以阅读的文字')
  return { title: name, ...shorten(text.trim()) }
}
export async function readFile(file: File) {
  if (file.size > 32e6) throw Error('文件超过 32 MB，请分批导入')
  const ext = file.name.toLowerCase().split('.').pop()
  if (ext === 'json') {
    const source = JSON.parse((await file.text()).replace(/^\uFEFF/, ''))
    if (source.schema === 1) return { backup: source }
    if (!Array.isArray(source)) throw Error('请提供织读完整备份或词条数组')
    return {
      rows: source.map((item) =>
        Array.isArray(item)
          ? item
          : typeof item === 'string'
            ? [item]
            : [item.word, item.meaning, item.example, item.note, item.kind, item.sense],
      ) as string[][],
    }
  }
  if (ext === 'xlsx') return { rows: readSheet(new Uint8Array(await file.arrayBuffer())) }
  const text = await file.text()
  const rows = csvRows(text, ext === 'tsv' || text.includes('\t') ? '\t' : ',')
  return { rows }
}
