import { findNegation } from './compose.ts'
import { lexicon, simplified } from './lexicon.ts'

// Chrome and Edge can translate on the device. The model is a one-time download and no text leaves the computer.
type Engine = {
  translate(text: string, options?: { signal?: AbortSignal }): Promise<string>
  destroy?(): void
}
type Api = {
  availability(pair: object): Promise<'available' | 'downloadable' | 'downloading' | 'unavailable'>
  create(options: object): Promise<Engine>
}
const pair = { sourceLanguage: 'zh', targetLanguage: 'en' }
const api = () => (globalThis as { Translator?: Api }).Translator
export type EngineState = 'available' | 'downloadable' | 'downloading' | 'unavailable'
export async function engineState(from = 'zh', to = 'en'): Promise<EngineState> {
  try {
    return (await api()?.availability({ sourceLanguage: from, targetLanguage: to })) || 'unavailable'
  } catch {
    return 'unavailable'
  }
}
let engine: Promise<Engine> | undefined
let reverse: Promise<Engine> | undefined
/** Must be called from a click the first time, because the browser asks for a user gesture before downloading. */
export function openEngine(progress?: (share: number) => void) {
  const translator = api()
  if (!translator) return Promise.reject(Error('这个浏览器没有自带翻译引擎'))
  return (engine ??= translator
    .create({
      ...pair,
      monitor(target: EventTarget) {
        target.addEventListener('downloadprogress', (event) =>
          progress?.((event as Event & { loaded: number }).loaded),
        )
      },
    })
    .catch((error) => {
      engine = undefined
      throw error
    }))
}
const hops = new Map<string, Promise<Engine>>()
/** Every other language goes through English, so one pack per language is enough for English and Chinese. */
export function openPack(from: string, to = 'en', progress?: (share: number) => void) {
  if (from === 'zh' && to === 'en') return openEngine(progress)
  if (from === 'en' && to === 'zh') return backwards()
  const translator = api()
  if (!translator) return Promise.reject(Error('这个浏览器没有自带翻译引擎'))
  const key = from + '>' + to
  let engine = hops.get(key)
  if (!engine) {
    engine = translator
      .create({
        sourceLanguage: from,
        targetLanguage: to,
        monitor(target: EventTarget) {
          target.addEventListener('downloadprogress', (event) =>
            progress?.((event as Event & { loaded: number }).loaded),
          )
        },
      })
      .catch((error) => {
        hops.delete(key)
        throw error
      })
    hops.set(key, engine)
  }
  return engine
}
/** An engine that would not open or stopped answering, so the sentences behind it do not each wait for it again. */
const broken = new Map<string, { reason: string; until: number }>()
export const renewEngines = () => broken.clear()
class Stuck extends Error {}
function within<Result>(work: Promise<Result>, limit: number, reason: string) {
  let timer: ReturnType<typeof setTimeout>
  return Promise.race([
    work,
    new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Stuck(reason)), limit)
    }),
  ]).finally(() => clearTimeout(timer))
}
function dropEngine(from: string, to: string, dead: Promise<Engine>) {
  if (from === 'zh' && to === 'en') {
    if (engine === dead) engine = undefined
  } else if (from === 'en' && to === 'zh') {
    if (reverse === dead) reverse = undefined
  } else if (hops.get(from + '>' + to) === dead) hops.delete(from + '>' + to)
  void dead.then((old) => old.destroy?.()).catch(() => {})
}
export const engineLimits = { open: 30_000, sentence: 20_000 }
/** The browser may shut its translator down at any time, and an engine opened before that never works again. */
async function attempt(text: string, from: string, to: string) {
  const key = from + '>' + to
  const down = broken.get(key)
  if (down && down.until > Date.now()) throw Error(down.reason)
  for (let last = false; ; last = true) {
    const opened = openPack(from, to)
    let open = false
    try {
      const ready = await within(opened, engineLimits.open, '翻译引擎一直没有打开')
      open = true
      const result = (await within(ready.translate(text), engineLimits.sentence, '翻译引擎没有回应')).trim()
      if (!result && text.trim()) throw Error('翻译引擎没有给出译文')
      broken.delete(key)
      return result
    } catch (error) {
      dropEngine(from, to, opened)
      const stuck = error instanceof Stuck
      if (!stuck && !last) continue
      const said = error instanceof Error ? error.message : String(error)
      const reason = open || stuck ? said : '翻译引擎打不开：' + said
      if (stuck || !open) broken.set(key, { reason, until: Date.now() + 60_000 })
      throw Error(reason)
    }
  }
}
/** One sentence of a page, with its link tags left in. */
export async function hop(text: string, from: string, to: string, keep: boolean) {
  const key = from + '>' + to + text
  const known = plain.get(key)
  if (known !== undefined) return known
  let result = await attempt(text, from, to)
  // Small models like to close a menu entry with a full stop.
  if (!/[.!?。！？]\s*$/.test(text)) result = result.replace(/(?<![.。])[.。]$/, '')
  if (keep) {
    if (plain.size >= 1600) plain.delete(plain.keys().next().value!)
    plain.set(key, result)
  }
  return result
}
const cache = new Map<string, string>()
/** Forgets everything translated, for private pages and for a reset. */
export const forgetTranslations = () => {
  cache.clear()
  plain.clear()
}
const filler = /[的了是在这那就也都和与及有个之]/
/** Share of the characters two Chinese texts have in common, ignoring order and function words. */
export function agreement(first: string, second: string) {
  const letters = (text: string) =>
    (simplified(text).match(/[\u3400-\u9fff]/g) || []).filter((char) => !filler.test(char))
  const one = letters(first),
    two = letters(second),
    size = one.length + two.length
  let shared = 0
  for (const char of one) {
    const at = two.indexOf(char)
    if (at < 0) continue
    shared++
    two.splice(at, 1)
  }
  return one.length ? (shared * 2) / size : 0
}
function backwards() {
  return (reverse ??= api()!
    .create({ sourceLanguage: 'en', targetLanguage: 'zh' })
    .catch((error) => {
      reverse = undefined
      throw error
    }))
}
/** Small models fail quietly. Text that does not come back as the same Chinese is not shown to a learner. */
async function survives(text: string, english: string) {
  const returned = await (await backwards()).translate(english)
  return agreement(text, returned) >= (/[。！？!?]$/.test(text) ? 0.7 : 0.75)
}
/** Returns an empty string when the result is not good enough to learn from. */
export async function translate(text: string, keep: boolean) {
  const known = cache.get(text)
  if (known !== undefined) return known
  const english = (await (await openEngine()).translate(text)).trim()
  const result = faithful(text, english) && (await survives(text, english)) ? english : ''
  if (keep) {
    if (cache.size >= 1500) cache.delete(cache.keys().next().value!)
    cache.set(text, result)
  }
  return result
}
const plain = new Map<string, string>()
/** Whole passages for reading beside the original. Nothing is judged or held back here, because the original stays in view. */
export async function convert(text: string, to: 'zh' | 'en', keep: boolean, from = ''): Promise<string> {
  if (from && from !== 'zh' && from !== 'en') {
    const english = await hop(text, from, 'en', keep)
    return to === 'en' ? english : convert(english, 'zh', keep)
  }
  const key = to + text
  const known = plain.get(key)
  if (known !== undefined) return known
  const engine = await (to === 'en' ? openEngine() : backwards())
  const parts: string[] = []
  // Long paragraphs lose sentences in small models, so they go through a few sentences at a time.
  let part = ''
  for (const sentence of text.match(/[^。！？!?.\n]+(?:[。！？!?\n]+|\.+(?=\s|$)|\.)*\s*|\S/g) || [text]) {
    if (part && part.length + sentence.length > 420) {
      parts.push(part)
      part = ''
    }
    part += sentence
  }
  if (part.trim()) parts.push(part)
  const output: string[] = []
  for (const piece of parts) output.push((await engine.translate(piece.trim())).trim())
  const result = output.join(to === 'en' ? ' ' : '')
  if (keep) {
    if (plain.size >= 800) plain.delete(plain.keys().next().value!)
    plain.set(key, result)
  }
  return result
}
const people: [RegExp, RegExp][] = [
  [/我|咱|本人|笔者|俺/, /\b(?:i|me|my|mine|myself|i['’](?:m|ve|d|ll))\b/i],
  [/我们|咱|本|我国|我/, /\b(?:we|us|our|ours|we['’](?:re|ve|d|ll))\b/i],
  [/你|您|大家|请|读者/, /\b(?:you|your|yours|you['’](?:re|ve|d|ll))\b/i],
  [/他|其|该|自己/, /\b(?:he|him|his|he['’](?:s|d|ll))\b/i],
  [/她|其|该|自己/, /\b(?:she|her|hers|she['’](?:s|d|ll))\b/i],
]
const bareVerbs = new Set(
  'become think realize repair be let put set go come feel seem mean allow enable require need want'.split(
    ' ',
  ),
)
for (const { verb } of lexicon.values()) if (verb) bareVerbs.add(verb.english.split(' ')[0])
const spelled: Record<string, string> = Object.fromEntries([
  ...'january february march april may june july august september october november december'
    .split(' ')
    .flatMap((name, index) => [
      [name, String(index + 1)],
      [name.slice(0, 3), String(index + 1)],
    ]),
  ...'one two three four five six seven eight nine ten eleven twelve'
    .split(' ')
    .map((word, index) => [word, String(index + 1)]),
  ...'first second third fourth fifth sixth seventh eighth ninth tenth eleventh twelfth'
    .split(' ')
    .map((word, index) => [word, String(index + 1)]),
  ['once', '1'],
  ['twice', '2'],
  ['half', '50'],
])
/** Whether every figure of a Chinese sentence is still there in English. Months and small numbers may be spelled out. */
export function figuresKept(source: string, english: string) {
  const plain = (text: string) => text.replace(/(?<=\d),(?=\d{3})/g, '')
  const value = (figure: string) => String(Number(figure))
  const said = new Set((plain(english).match(/\d+(?:\.\d+)?/g) || []).map(value))
  for (const word of english.toLowerCase().match(/[a-z]+/g) || []) if (spelled[word]) said.add(spelled[word])
  return Array.from(plain(source).matchAll(/\d+(?:\.\d+)?/g)).every(({ 0: figure, index }) => {
    // 3.5万 is 35,000, and 15点 may be 3 p.m.
    const next = plain(source)
      .slice(index + figure.length)
      .trimStart()
    if (/^[多余]?[十百千万亿]/.test(next)) return true
    const hour = /^(?:点|时|:|：)/.test(next) && Number(figure) > 12 ? String(Number(figure) - 12) : ''
    return said.has(value(figure)) || (!!hour && said.has(hour))
  })
}
const numberWords =
  /[零一二两三四五六七八九十百千万亿半]|\b(?:zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|hundred|thousand|million|billion|half|dozen)\b/
/**
 * A clause is translated without its neighbours, so check what machine translation tends to invent or lose:
 * a subject, a negation, a figure, or a leftover Chinese name.
 */
export function faithful(source: string, english: string) {
  if (!english || /[\u3400-\u9fff\u3040-\u30ff]/.test(english) || /[<>{}]|https?:/.test(english)) return false
  const words = english.match(/[a-z]+(?:['’-][a-z]+)*/gi)?.length || 0
  const length = source.match(/[\u3400-\u9fff]/g)?.length || 0
  if (words < 2 || words > length * 1.6 + 5 || words < length * 0.22) return false
  if (people.some(([chinese, pronoun]) => pronoun.test(english) && !chinese.test(source))) return false
  // A clause without its subject comes out as an order: 支持企业… → "Support enterprises…".
  if (
    bareVerbs.has(english.match(/^[a-z]+/i)?.[0].toLowerCase() || '') &&
    !/^(?:请|别|不要|让我们|快)/.test(source)
  )
    return false
  const first = english.match(/^[a-z]+/i)?.[0].toLowerCase() || ''
  if (/s$/.test(first) && (bareVerbs.has(first.slice(0, -1)) || bareVerbs.has(first.slice(0, -2))))
    return false
  // 为, 从 and 把 at the start need the clause before or after them.
  if (
    /^(?:为(?!了|什么|何)|从(?!.*(?:到|开始|起|来看|而))|自(?!己|动|然|从)|把|将|被|让|使|令|由|与|和|跟|及|之|而|或|对(?!于)|向|往|比)/.test(
      source,
    )
  )
    return false
  if (
    /\b(?:that|to|of|for|and|or|the|a|an|is|are|was|were|with|in|on|at|by|from|which|as)[.,!?]?$/i.test(
      english,
    )
  )
    return false
  // Headline capitals mean the model read it as a title and strung nouns together.
  if ((english.slice(1).match(/(?<![.!?:] )\b[A-Z][a-z]{2,}/g)?.length || 0) > Math.max(1, words * 0.3))
    return false
  if (findNegation(source) !== findNegation(english)) return false
  const figures = (text: string) =>
    (text.match(/\d+(?:[.,:]\d+)*/g) || []).map((item) => item.replace(/,/g, ''))
  const before = figures(source),
    after = figures(english)
  if (!numberWords.test(source)) return before.sort().join() === after.sort().join()
  return before.every((item) => after.includes(item) || /[万亿]/.test(source))
}
