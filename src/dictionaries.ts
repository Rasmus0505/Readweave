import type { Entry, Profile } from './model.ts'

/** The two that come with the extension. Everything else is a file the reader brought along. */
export const builtIn = [
  { id: 'zh', name: 'ECDICT 英汉', note: '58 万词条，查得到，释义偏简略' },
  { id: 'en', name: 'ECDICT 英英', note: '用英语解释英语，常用词才有' },
]
export interface OwnDictionary {
  id: string
  name: string
  entries: number
  added: number
}
export const webDictionaries: Record<string, [name: string, address: (word: string) => string]> = {
  cambridge: [
    '剑桥',
    (word) => `https://dictionary.cambridge.org/dictionary/english-chinese-simplified/${dashed(word)}`,
  ],
  oxford: [
    '牛津学习',
    (word) => `https://www.oxfordlearnersdictionaries.com/search/english/?q=${encodeURIComponent(word)}`,
  ],
  longman: ['朗文', (word) => `https://www.ldoceonline.com/dictionary/${dashed(word)}`],
  collins: ['柯林斯', (word) => `https://www.collinsdictionary.com/dictionary/english/${dashed(word)}`],
  webster: ['韦氏', (word) => `https://www.merriam-webster.com/dictionary/${encodeURIComponent(word)}`],
  youdao: ['有道', (word) => `https://dict.youdao.com/result?word=${encodeURIComponent(word)}&lang=en`],
}
const dashed = (word: string) => encodeURIComponent(word.toLowerCase().replace(/[\s']+/g, '-'))

let opened: Promise<IDBDatabase> | undefined
function base() {
  return (opened ??= new Promise<IDBDatabase>((resolve, reject) => {
    const open = indexedDB.open('readweave-dictionaries', 1)
    open.onupgradeneeded = () => {
      open.result.createObjectStore('list', { keyPath: 'id' })
      open.result.createObjectStore('words')
    }
    open.onsuccess = () => {
      open.result.onversionchange = () => {
        open.result.close()
        opened = undefined
      }
      resolve(open.result)
    }
    open.onerror = () => reject(Error('词典库打不开'))
  }).catch((error) => {
    opened = undefined
    throw error
  }))
}
const done = (step: IDBTransaction) =>
  new Promise<void>((resolve, reject) => {
    step.oncomplete = () => resolve()
    step.onabort = step.onerror = () =>
      reject(Error(step.error?.name === 'QuotaExceededError' ? '磁盘空间不够' : '词典没有保存成功'))
  })
const result = <Value>(ask: IDBRequest<Value>) =>
  new Promise<Value>((resolve, reject) => {
    ask.onsuccess = () => resolve(ask.result)
    ask.onerror = () => reject(ask.error)
  })
export async function ownDictionaries(): Promise<OwnDictionary[]> {
  const list = await result((await base()).transaction('list').objectStore('list').getAll())
  return (list as OwnDictionary[]).sort((first, second) => first.added - second.added)
}
const keyOf = (id: string, word: string) => id + '\n' + word
export async function addDictionary(
  name: string,
  words: Map<string, string>,
  progress: (share: number) => void = () => {},
) {
  const db = await base()
  const id = 'own-' + crypto.randomUUID().slice(0, 8)
  const entries = Array.from(words)
  try {
    for (let start = 0; start < entries.length; start += 4000) {
      const step = db.transaction('words', 'readwrite')
      const store = step.objectStore('words')
      for (const [word, text] of entries.slice(start, start + 4000)) store.put(text, keyOf(id, word))
      await done(step)
      progress(Math.min(1, (start + 4000) / entries.length))
    }
    const step = db.transaction('list', 'readwrite')
    const item: OwnDictionary = { id, name: name.slice(0, 60), entries: entries.length, added: Date.now() }
    step.objectStore('list').put(item)
    await done(step)
    return item
  } catch (error) {
    await removeDictionary(id).catch(() => {})
    throw error
  }
}
export async function removeDictionary(id: string) {
  const step = (await base()).transaction(['list', 'words'], 'readwrite')
  step.objectStore('list').delete(id)
  step.objectStore('words').delete(IDBKeyRange.bound(keyOf(id, ''), keyOf(id, '\uffff')))
  await done(step)
}
export async function clearDictionaries() {
  const step = (await base()).transaction(['list', 'words'], 'readwrite')
  step.objectStore('list').clear()
  step.objectStore('words').clear()
  await done(step)
}
export const linkMark = '@@@LINK='
async function read(id: string, words: string[]) {
  const store = (await base()).transaction('words').objectStore('words')
  for (const word of words) {
    let text = (await result(store.get(keyOf(id, word)))) as string | undefined
    for (let hops = 0; text?.startsWith(linkMark) && hops < 4; hops++)
      text = (await result(store.get(keyOf(id, text.slice(linkMark.length))))) as string | undefined
    if (text && !text.startsWith(linkMark)) return text
  }
}
/** What each chosen dictionary says, in the reader's order. */
export async function consult(entry: Entry, profile: Profile): Promise<NonNullable<Entry['sources']>> {
  const own = profile.dicts.some((id) => id.startsWith('own-')) ? await ownDictionaries().catch(() => []) : []
  const found = await Promise.all(
    profile.dicts.map(async (id) => {
      if (id === 'zh') return { id, name: '英汉', text: entry.meaning }
      if (id === 'en') return { id, name: '英英', text: entry.english }
      const dictionary = own.find((item) => item.id === id)
      const words = [...new Set([entry.word.trim().toLowerCase().replace(/[’‘]/g, "'"), entry.lemma])]
      const text = dictionary && (await read(id, words).catch(() => undefined))
      return { id, name: dictionary?.name || '', text: text || '' }
    }),
  )
  const list = found.filter((item) => item.text)
  // The reader's own correction outranks every dictionary.
  if (entry.origin === '个人纠正')
    return [{ id: 'mine', name: '我的释义', text: entry.meaning }, ...list.filter((item) => item.id !== 'zh')]
  // Someone who nearly knows the word is better served by the English explanation.
  const zh = list.findIndex((item) => item.id === 'zh'),
    en = list.findIndex((item) => item.id === 'en')
  if (profile.dictAuto && en > zh && zh >= 0 && entry.known - profile.aid * 0.35 > 0.36)
    list.splice(zh, 0, ...list.splice(en, 1))
  return list.length ? list : [{ id: 'zh', name: '', text: entry.meaning }]
}
