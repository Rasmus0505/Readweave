// Reads dictionary files people already own: MDict (.mdx), StarDict and plain tables.
import { gunzipSync, unzipSync, unzlibSync } from 'fflate'
import { linkMark } from './dictionaries.ts'
import { normalize, safeKey } from './model.ts'

const longest = 3000
const named: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  middot: '·',
}
/** Dictionary pages are written for their own style sheets. Only their text and line breaks are kept. */
export function plainText(source: string) {
  if (!/[<&`]/.test(source)) return source.trim().slice(0, longest)
  return source
    .replace(/<(script|style|head|rt|rp)\b[\s\S]*?<\/\1\s*>/gi, '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/`\d+`/g, '')
    .replace(/\s*\n\s*/g, ' ')
    .replace(/<(?:br|hr)\b[^>]*>|<\/(?:p|div|li|tr|h\d|dd|dt|section|table|ul|ol)\s*>/gi, '\n')
    .replace(/<li\b[^>]*>/gi, '\n· ')
    .replace(/<(?:p|div|h\d|tr|dd|dt|section)\b[^>]*>/gi, '\n')
    .replace(/<[^>]*>/g, '')
    .replace(/&#(x?)([\da-f]+);/gi, (_, hex, code) => {
      const point = Number.parseInt(code, hex ? 16 : 10)
      return point > 0 && point < 0x110000 ? String.fromCodePoint(point) : ''
    })
    .replace(/&([a-z]+);/gi, (all, name) => named[name.toLowerCase()] ?? all)
    .replace(/[^\S\n]+/g, ' ')
    .replace(/ ?\n ?/g, '\n')
    .replace(/\n{2,}/g, '\n')
    .replace(/· \n/g, '· ')
    .trim()
    .slice(0, longest)
}
class Shelf {
  words = new Map<string, string>()
  add(word: string, body: string) {
    const key = normalize(word).slice(0, 125)
    if (!key || !safeKey(key) || !/[a-z]/.test(key)) return
    const link = body.trim().startsWith(linkMark)
    const text = link ? linkMark + normalize(body.trim().slice(linkMark.length)) : plainText(body)
    if (!text || text === linkMark + key) return
    const known = this.words.get(key)
    if (!known || known.startsWith(linkMark)) this.words.set(key, link && known ? known : text)
    else if (!link && !known.includes(text)) this.words.set(key, (known + '\n' + text).slice(0, longest))
  }
}

export function ripemd128(input: Uint8Array) {
  // Word order and rotations of the four rounds on both sides, as given in the RIPEMD paper.
  const order1 = [
    0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 7, 4, 13, 1, 10, 6, 15, 3, 12, 0, 9, 5, 2, 14, 11,
    8, 3, 10, 14, 4, 9, 15, 8, 1, 2, 7, 0, 6, 13, 11, 5, 12, 1, 9, 11, 10, 0, 8, 12, 4, 13, 3, 7, 15, 14, 5,
    6, 2,
  ]
  const order2 = [
    5, 14, 7, 0, 9, 2, 11, 4, 13, 6, 15, 8, 1, 10, 3, 12, 6, 11, 3, 7, 0, 13, 5, 10, 14, 15, 8, 12, 4, 9, 1,
    2, 15, 5, 1, 3, 7, 14, 6, 9, 11, 8, 12, 2, 10, 0, 4, 13, 8, 6, 4, 1, 3, 11, 15, 0, 5, 12, 2, 13, 9, 7, 10,
    14,
  ]
  const turn1 = [
    11, 14, 15, 12, 5, 8, 7, 9, 11, 13, 14, 15, 6, 7, 9, 8, 7, 6, 8, 13, 11, 9, 7, 15, 7, 12, 15, 9, 11, 7,
    13, 12, 11, 13, 6, 7, 14, 9, 13, 15, 14, 8, 13, 6, 5, 12, 7, 5, 11, 12, 14, 15, 14, 15, 9, 8, 9, 14, 5, 6,
    8, 6, 5, 12,
  ]
  const turn2 = [
    8, 9, 9, 11, 13, 15, 15, 5, 7, 7, 8, 11, 14, 14, 12, 6, 9, 13, 15, 7, 12, 8, 9, 11, 7, 7, 12, 7, 6, 15,
    13, 11, 9, 7, 15, 11, 8, 6, 6, 14, 12, 13, 5, 14, 13, 13, 7, 5, 15, 5, 8, 11, 14, 14, 6, 14, 6, 9, 12, 9,
    12, 5, 15, 8,
  ]
  const mix = [
    (x: number, y: number, z: number) => x ^ y ^ z,
    (x: number, y: number, z: number) => (x & y) | (~x & z),
    (x: number, y: number, z: number) => (x | ~y) ^ z,
    (x: number, y: number, z: number) => (x & z) | (y & ~z),
  ]
  const add1 = [0, 0x5a827999, 0x6ed9eba1, 0x8f1bbcdc],
    add2 = [0x50a28be6, 0x5c4dd124, 0x6d703ef3, 0]
  const size = ((input.length + 72) >> 6) << 6
  const data = new Uint8Array(size)
  data.set(input)
  data[input.length] = 0x80
  const view = new DataView(data.buffer)
  view.setUint32(size - 8, input.length * 8, true)
  let state = [0x67452301, 0xefcdab89, 0x98badcfe, 0x10325476]
  const turn = (value: number, count: number) => (value << count) | (value >>> (32 - count))
  for (let start = 0; start < size; start += 64) {
    let [a, b, c, d] = state,
      [e, f, g, h] = state
    for (let step = 0; step < 64; step++) {
      const round = step >> 4
      const one = turn(
        (a + mix[round](b, c, d) + view.getUint32(start + order1[step] * 4, true) + add1[round]) | 0,
        turn1[step],
      )
      ;[a, d, c, b] = [d, c, b, one]
      const two = turn(
        (e + mix[3 - round](f, g, h) + view.getUint32(start + order2[step] * 4, true) + add2[round]) | 0,
        turn2[step],
      )
      ;[e, h, g, f] = [h, g, f, two]
    }
    state = [(state[1] + c + h) | 0, (state[2] + d + e) | 0, (state[3] + a + f) | 0, (state[0] + b + g) | 0]
  }
  const output = new Uint8Array(16)
  state.forEach((value, index) => new DataView(output.buffer).setUint32(index * 4, value, true))
  return output
}
/** Many MDX files scramble their word list with a key that is stored right beside it. */
function unscramble(block: Uint8Array) {
  const seed = new Uint8Array(8)
  seed.set(block.subarray(4, 8))
  seed.set([0x95, 0x36, 0, 0], 4)
  const key = ripemd128(seed)
  const output = block.slice()
  let previous = 0x36
  for (let index = 8; index < block.length; index++) {
    const byte = block[index],
      at = index - 8
    output[index] = ((byte >> 4) | (byte << 4)) & 0xff
    output[index] ^= previous ^ (at & 0xff) ^ key[at % 16]
    previous = byte
  }
  return output
}
function unpack(block: Uint8Array) {
  if (block[0] === 0) return block.subarray(8)
  if (block[0] === 2) return unzlibSync(block.subarray(8))
  throw Error(block[0] === 1 ? '这本词典用了旧的 LZO 压缩，暂时读不了' : '没有认出这本词典的压缩方式')
}
export function readMdx(bytes: Uint8Array) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const head = view.getUint32(0)
  if (head > 1e6 || head + 8 > bytes.length) throw Error('这不是 MDX 词典')
  const header = new TextDecoder('utf-16le').decode(bytes.subarray(4, 4 + head))
  const attribute = (name: string) => header.match(new RegExp(`\\b${name}="([^"]*)"`))?.[1] || ''
  const version = Number.parseFloat(attribute('GeneratedByEngineVersion')) || 1
  if (version >= 3) throw Error('暂不支持 MDX 3.0，请换 2.0 版本的文件')
  const encrypted = attribute('Encrypted') === 'Yes' ? 1 : Number(attribute('Encrypted')) || 0
  if (encrypted & 1) throw Error('这本词典需要注册码，打不开')
  let encoding = attribute('Encoding').toLowerCase() || 'utf-8'
  if (/^gb/.test(encoding)) encoding = 'gb18030'
  const wide = encoding === 'utf-16'
  const decoder = new TextDecoder(wide ? 'utf-16le' : encoding)
  const modern = version >= 2
  let at = 4 + head + 4
  const width = modern ? 8 : 4
  const next = (source = view, position?: { at: number }) => {
    const spot = position ? position.at : at
    const value = modern ? Number(source.getBigUint64(spot)) : source.getUint32(spot)
    if (position) position.at += width
    else at += width
    return value
  }
  const keyBlocks = next()
  next()
  if (modern) next()
  const infoSize = next(),
    keySize = next()
  if (modern) at += 4
  let info: Uint8Array = bytes.subarray(at, at + infoSize)
  if (modern) info = unpack(encrypted & 2 ? unscramble(info) : info)
  at += infoSize
  const infoView = new DataView(info.buffer, info.byteOffset, info.byteLength)
  const spot = { at: 0 }
  const keys: [number, string][] = []
  const unit = wide ? 2 : 1
  let block = at
  for (let index = 0; index < keyBlocks; index++) {
    next(infoView, spot)
    for (let side = 0; side < 2; side++) {
      const length = modern ? infoView.getUint16(spot.at) : infoView.getUint8(spot.at)
      spot.at += (modern ? 2 : 1) + (length + (modern ? 1 : 0)) * unit
    }
    const packed = next(infoView, spot)
    next(infoView, spot)
    const data = unpack(bytes.subarray(block, block + packed))
    block += packed
    const dataView = new DataView(data.buffer, data.byteOffset, data.byteLength)
    const cursor = { at: 0 }
    while (cursor.at + width < data.length) {
      const offset = next(dataView, cursor)
      let end = cursor.at
      while (end < data.length && (data[end] || (wide && data[end + 1]))) end += unit
      keys.push([offset, decoder.decode(data.subarray(cursor.at, end))])
      cursor.at = end + unit
    }
  }
  at += keySize
  const recordBlocks = next()
  next()
  next()
  next()
  const sizes: number[] = []
  for (let index = 0; index < recordBlocks; index++) {
    sizes.push(next())
    next()
  }
  const shelf = new Shelf()
  let key = 0,
    base = 0
  for (const packed of sizes) {
    const data = unpack(bytes.subarray(at, at + packed))
    at += packed
    for (; key < keys.length && keys[key][0] < base + data.length; key++) {
      const end = Math.min(data.length, (keys[key + 1]?.[0] ?? Infinity) - base)
      shelf.add(keys[key][1], decoder.decode(data.subarray(keys[key][0] - base, end)).replace(/\0+$/, ''))
    }
    base += data.length
  }
  return {
    name: plainText(attribute('Title').replace(/&lt;/g, '<').replace(/&gt;/g, '>')),
    words: shelf.words,
  }
}
type Files = Record<string, Uint8Array>
export function readStarDict(files: Files) {
  const pick = (pattern: RegExp) => Object.entries(files).find(([name]) => pattern.test(name))?.[1]
  const open = (data?: Uint8Array) => (data?.[0] === 0x1f && data[1] === 0x8b ? gunzipSync(data) : data)
  const info = pick(/\.ifo$/i),
    index = open(pick(/\.idx(?:\.gz)?$/i)),
    body = open(pick(/\.dict(?:\.dz)?$/i))
  if (!info || !index || !body) throw Error('StarDict 词典要同时选中 .ifo、.idx 和 .dict（或 .dict.dz）')
  const about = new TextDecoder().decode(info)
  const field = (name: string) => about.match(new RegExp(`^${name}=(.*)$`, 'm'))?.[1].trim() || ''
  const wide = field('idxoffsetbits') === '64',
    types = field('sametypesequence')
  const view = new DataView(index.buffer, index.byteOffset, index.byteLength)
  const decoder = new TextDecoder()
  const shelf = new Shelf()
  for (let at = 0; at < index.length;) {
    const end = index.indexOf(0, at)
    if (end < 0 || end + (wide ? 13 : 9) > index.length) break
    const word = decoder.decode(index.subarray(at, end))
    const offset = wide ? Number(view.getBigUint64(end + 1)) : view.getUint32(end + 1)
    const size = view.getUint32(end + (wide ? 9 : 5))
    at = end + (wide ? 13 : 9)
    let data = body.subarray(offset, offset + size)
    const texts: string[] = []
    for (let step = 0; data.length; step++) {
      const type = types ? types[step] : String.fromCharCode(data[0])
      if (!type) break
      if (!types) data = data.subarray(1)
      const last = !!types && step === types.length - 1
      if (/[A-Z]/.test(type)) {
        // Pictures and sounds carry their own length and are skipped.
        const length = last ? data.length : new DataView(data.buffer, data.byteOffset).getUint32(0) + 4
        data = data.subarray(length)
        continue
      }
      const stop = last ? -1 : data.indexOf(0)
      const piece = stop < 0 ? data : data.subarray(0, stop)
      if (/[mltgxhywkn]/.test(type)) texts.push(decoder.decode(piece))
      data = stop < 0 ? data.subarray(data.length) : data.subarray(stop + 1)
    }
    shelf.add(word, texts.join('\n'))
  }
  return { name: field('bookname'), words: shelf.words }
}
/** One word per line: the word, then a tab or a comma, then what it means. */
export function readTable(text: string) {
  const shelf = new Shelf()
  const rows = text.replace(/^\ufeff/, '').split(/\r?\n/)
  const tabs = rows.slice(0, 50).filter((row) => row.includes('\t')).length > Math.min(25, rows.length / 2.5)
  for (const row of rows) {
    const match = tabs ? row.match(/^([^\t]+)\t(.+)$/) : row.match(/^"?([^",]+)"?\s*,\s*"?(.+?)"?$/)
    if (match) shelf.add(match[1], match[2].replace(/\\n/g, '\n').replace(/""/g, '"'))
  }
  return { name: '', words: shelf.words }
}
export async function readDictionary(list: File[]) {
  const files: Files = {}
  for (const file of list) {
    if (file.size > 700e6) throw Error('这个文件太大了，请选 700 MB 以内的')
    const bytes = new Uint8Array(await file.arrayBuffer())
    if (/\.zip$/i.test(file.name)) {
      let size = 0
      Object.assign(
        files,
        unzipSync(bytes, {
          filter: ({ name, originalSize }) => {
            if (!/\.(?:mdx|ifo|idx|idx\.gz|dict|dict\.dz|csv|tsv|txt)$/i.test(name)) return false
            if ((size += originalSize) > 900e6) throw Error('压缩包太大了')
            return true
          },
        }),
      )
    } else files[file.name] = bytes
  }
  const names = Object.keys(files)
  const mdx = names.find((name) => /\.mdx$/i.test(name))
  const table = names.find((name) => /\.(?:csv|tsv|txt)$/i.test(name))
  const found = mdx
    ? readMdx(files[mdx])
    : names.some((name) => /\.(?:ifo|idx|dict|dz)/i.test(name))
      ? readStarDict(files)
      : table
        ? readTable(new TextDecoder().decode(files[table]))
        : undefined
  if (!found) throw Error('请选择 .mdx、StarDict 或 CSV / TSV / TXT 词典文件')
  if (!found.words.size) throw Error('没有在文件里读到英语词条')
  const file = (mdx || table || names[0]).split('/').pop()!
  const name = /^title/i.test(found.name) ? '' : found.name
  return { name: name || file.replace(/\.[^.]+$/, ''), words: found.words }
}
