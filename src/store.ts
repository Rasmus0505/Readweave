import {
  emptyConfig,
  hash,
  initial,
  levelDefaults,
  studyFrom,
  type Config,
  type Controls,
  type Data,
} from './model.ts'

// The library is split across many keys, so noting one minute of reading never rewrites every card and article.
const shards = 32
const local = () => chrome.storage.local
const shardOf = (id: string) => 'cards:' + (Number.parseInt(hash(id), 36) % shards).toString(36)
const articleKey = (id: string) => 'article:' + id
export type Dirty = 'core' | 'days' | 'chats' | 'cards' | 'articles' | `card:${string}` | `article:${string}`
export interface Saved {
  data: Data
  config: Config
  controls?: Controls
}

function core(data: Data) {
  const { cards: _cards, articles: _articles, days: _days, chats: _chats, ...rest } = data
  return rest
}
function group(data: Data, only?: Set<string>) {
  const result: Record<string, Data['cards']> = {}
  for (let index = 0; index < shards; index++) {
    const key = 'cards:' + index.toString(36)
    if (!only || only.has(key)) result[key] = {}
  }
  for (const [id, card] of Object.entries(data.cards)) {
    const key = shardOf(id)
    if (result[key]) result[key][id] = card
  }
  return result
}
function everything(data: Data) {
  return {
    data: core(data),
    days: data.days,
    chats: data.chats,
    ...group(data),
    ...Object.fromEntries(Object.entries(data.articles).map(([id, article]) => [articleKey(id), article])),
  }
}
export function withDefaults(saved: Partial<Data> = {}): Data {
  const defaults = initial()
  const profile = { ...defaults.profile, ...saved.profile }
  // Before 0.4.0 the share was a ceiling the word list never reached, and buttons were left alone.
  if (saved.profile && !saved.profile.mode) {
    profile.languageShare = levelDefaults(profile.level).languageShare
    profile.interfaceText = true
  }
  // Until 0.7.0 the study share followed from the everyday one, and whole sentences had a switch of their own.
  if (saved.profile && saved.profile.studyShare === undefined)
    profile.studyShare = studyFrom(profile.languageShare)
  const { sentenceEngine } = profile as { sentenceEngine?: boolean }
  if (sentenceEngine === false && !saved.profile?.rewriteUnit) profile.rewriteUnit = 'words'
  delete (profile as { sentenceEngine?: boolean }).sentenceEngine
  // 0.6.0 replaced the highlighter and the tint with thin lines. Whoever wants the old look can choose it again.
  if (saved.profile && !saved.profile.look) {
    if (profile.markStyle === 'marker') profile.markStyle = 'thread'
    if (profile.changeStyle === 'tint') profile.changeStyle = 'line'
    profile.look = 2
  }
  profile.voice = { ...defaults.profile.voice, ...saved.profile?.voice }
  profile.reader = { ...defaults.profile.reader, ...saved.profile?.reader }
  return { ...defaults, ...saved, profile }
}
export function assemble(all: Record<string, any>): Data {
  const data = withDefaults(all.data)
  if (all.days) data.days = all.days
  if (all.chats) data.chats = all.chats
  for (const [key, value] of Object.entries(all)) {
    if (key.startsWith('cards:')) Object.assign(data.cards, value)
    else if (key.startsWith('article:')) data.articles[value.id] = value
  }
  return data
}
export async function load(): Promise<Saved> {
  const all = (await local().get(null)) as Record<string, any>
  const data = assemble(all)
  // 0.2.0 and earlier kept the whole library under one key.
  if (all.data?.cards) await local().set(everything(data))
  return { data, config: all.config || emptyConfig(), controls: all.controls }
}
export async function write(data: Data, dirty: Set<Dirty>) {
  const values: Record<string, unknown> = {},
    removed: string[] = [],
    changed = new Set<string>()
  data.changed = Date.now()
  values.data = core(data)
  if (dirty.has('days')) values.days = data.days
  if (dirty.has('chats')) values.chats = data.chats
  for (const item of dirty) {
    if (item.startsWith('card:')) changed.add(shardOf(item.slice(5)))
    else if (item.startsWith('article:')) {
      const id = item.slice(8)
      if (data.articles[id]) values[articleKey(id)] = data.articles[id]
      else removed.push(articleKey(id))
    }
  }
  Object.assign(values, dirty.has('cards') ? group(data) : changed.size ? group(data, changed) : {})
  await local().set(values)
  if (removed.length) await local().remove(removed)
}
export async function replace(data: Data) {
  const keys = Object.keys(await local().get(null))
  const values = everything(data)
  await local().set(values)
  const stale = keys.filter((key) => key.startsWith('article:') && !(key in values))
  if (stale.length) await local().remove(stale)
}
