import { createReadStream, existsSync } from 'node:fs'
import { mkdir, writeFile, readFile, rename } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { parse } from 'csv-parse'

const revision = '39cfb9672c0906b63569e0453c2e6abfb9ab182a'
const source = `https://raw.githubusercontent.com/skywind3000/ECDICT/${revision}`
const digest = 'd1ecbdf9ee2b920afb6f430ca6b6bb9f559588cf0dff86e04bd255f9390843cc'
const location = '.cache/ecdict.csv'
const folder = '.cache/dictionary'
await mkdir(folder, { recursive: true })
async function download(name, file, expected) {
  const cached = existsSync(file)
  const target = cached ? file : `${file}.part`
  if (!cached)
    execFileSync('curl', ['-fsSL', '--retry', '3', `${source}/${name}`, '-o', target], { stdio: 'inherit' })
  if (
    createHash('sha256')
      .update(await readFile(target))
      .digest('hex') !== expected
  )
    throw Error(`ECDICT 校验不符，请检查 ${target}`)
  if (!cached) await rename(target, file)
}
await download('ecdict.csv', location, digest)
await download(
  'LICENSE',
  '.cache/ECDICT-LICENSE',
  'f8552dd246f61a4e064569eae6194a01c6b3d63b03bf27c6ca863593c549ed0f',
)
const rows = createReadStream(location).pipe(parse({ columns: true, skip_empty_lines: true }))
const partitions = new Map()
const aliases = new Map()
const vocab = new Map()
const phrases = new Set()
const clean = (text, limit) =>
  text
    .replace(/\\n/g, '\n')
    .replace(/\[网络\][^\n]*/g, '')
    .trim()
    .slice(0, limit)
for await (const row of rows) {
  const key = row.word.trim().toLowerCase()
  if (!/^[a-z][a-z'-]{0,31}( [a-z][a-z'-]*){0,3}$/.test(key) || key.length > 48) continue
  const rank = Number(row.frq) || Number(row.bnc) || 0
  const phrase = key.includes(' ')
  const gloss = clean(row.translation, 240)
  if (!gloss || (!phrase && !rank && !row.tag && !row.phonetic && !row.definition && !row.exchange)) continue
  const stem = row.exchange.match(/(?:^|\/)0:([a-z'-]+)(?:\/|$)/)?.[1]
  const entry = [gloss, row.phonetic, clean(row.definition, 240), rank, row.tag, row.exchange, stem || '']
  if (vocab.has(key) && (!rank || row.word !== key)) continue
  vocab.set(key, entry)
  if (phrase) phrases.add(key)
  for (const form of row.exchange.split('/')) {
    const [kind, word] = form.split(':')
    if (
      !stem &&
      /^[pid3srt]$/.test(kind) &&
      word &&
      /^[a-z'-]+$/.test(word) &&
      word !== key &&
      !aliases.has(word)
    )
      aliases.set(word, key)
  }
}
for (const [word, stem] of aliases) {
  if (!vocab.has(word)) vocab.set(word, ['', '', '', 0, '', '', stem])
}
const index = Object.create(null)
for (const [key, entry] of vocab) {
  const stem = entry[6] && vocab.get(entry[6])
  const rank = stem?.[3] || entry[3] || 0
  if ((rank || entry[4] || stem?.[4]) && !phrases.has(key))
    index[key] = [rank, stem ? entry[6] : '', entry[4] || stem?.[4] || '']
  const bucket = key.charCodeAt(0) - 97
  const id = `${bucket}-${(key.charCodeAt(1) || 0) % 8}`
  if (!partitions.has(id)) partitions.set(id, Object.create(null))
  partitions.get(id)[key] = entry
}
for (let bucket = 0; bucket < 26; bucket++)
  for (let part = 0; part < 8; part++) {
    const id = `${bucket}-${part}`
    await writeFile(`${folder}/${id}.json`, JSON.stringify(partitions.get(id) || {}))
  }
const stats = {
  revision,
  sha256: digest,
  entries: vocab.size,
  rankedOrPhrases: Object.keys(index).length,
  phrases: phrases.size,
}
await writeFile(`${folder}/index.json`, JSON.stringify(index))
await writeFile(`${folder}/meta.json`, JSON.stringify(stats))
console.log(stats)
