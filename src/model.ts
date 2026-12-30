import type { ForeignChoice } from './tongue.ts'
export const levels = [
  'A0 · 起步',
  'A1 · 入门',
  'A2 · 基础',
  'B1 · 进阶',
  'B2 · 独立',
  'C1 · 熟练',
  'C2 · 精通',
]
export const ranks = [180, 650, 1500, 3000, 5200, 9000, 16000]
export const goals = [
  '日常交流',
  '独立阅读',
  '中高考',
  '四级',
  '六级',
  '考研',
  '雅思',
  '托福',
  '留学',
  '职场',
  '科技',
  '经济金融',
  '学术写作',
  '旅行',
]
export const skillNames = {
  read: '阅读理解',
  recall: '主动回忆',
  listen: '听辨',
  speak: '发音',
  spell: '拼写',
  sentence: '造句',
  use: '实际运用',
}
export const kinds = ['单词', '短语', '语法', '语域', '文化', '表达'] as const
export type Skill = keyof typeof skillNames
export type Kind = (typeof kinds)[number]
export type Grade = 0 | 1 | 2 | 3
export type Scope = 'page' | 'tab' | 'site' | 'global'
export type Task = 'translate' | 'rewrite' | 'explain' | 'coach' | 'practice' | 'speech'
export type Voice = {
  accent: string
  voice: string
  rate: number
  lookup: boolean
  hover: boolean
  repeat: number
  pause: number
  adaptive: boolean
  shadow: boolean
  autoRead: boolean
  remote: boolean
}
export type Mode = 'daily' | 'study' | 'full'
export const modes: [Mode, string, string][] = [
  ['daily', '日常', '英语少一点'],
  ['study', '学习', '英语更多'],
  ['full', '全英文', '整页英语'],
]
export const asMode = (value: unknown): Mode => (value === 'study' || value === 'full' ? value : 'daily')
export const nextMode = (mode: Mode): Mode => ({ daily: 'study', study: 'full', full: 'daily' })[mode] as Mode
export type Theme = 'auto' | 'light' | 'dark'
export type MarkStyle = 'marker' | 'thread' | 'dot'
export type ReaderLook = {
  size: number
  leading: number
  width: number
  face: 'serif' | 'sans'
  tone: 'auto' | 'paper' | 'night'
}
export interface Profile {
  theme: Theme
  markStyle: MarkStyle
  dock: 'right' | 'left'
  recallGoal: number
  reader: ReaderLook
  level: number
  initialized: boolean
  goals: string[]
  aim: string
  interests: string[]
  /** How much of a page is English in the everyday mode, and in the study mode. */
  languageShare: number
  studyShare: number
  lexical: number
  syntax: number
  span: number
  aid: number
  voice: Voice
  interfaceText: boolean
  originalOnly: boolean
  hoverHints: boolean
  privateMode: boolean
  excluded: string[]
  checks: boolean
  rewards: boolean
  coachMemory: boolean
  remotePages: boolean
  autoReview: boolean
  /** Everyday reading, a study session with more English, or pages entirely in English. */
  mode: Mode
  /** What gets replaced on a mixed page. */
  rewriteUnit: 'auto' | 'words' | 'sentences'
  /** Where the Chinese goes when a page is entirely in English. */
  fullChinese: 'hover' | 'below' | 'blur'
  /** Reviews and tests move the share and the difficulty a little. Off once the reader has set them by hand. */
  autoTune: boolean
  /** Words looked up on a page join the review plan by themselves. */
  autoCollect: boolean
  /** The three-minute session built from sentences read today. */
  dailyDrill: boolean
  /** Make hard English pages easier. */
  simplifyEnglish: boolean
  /** How rewritten stretches show themselves on a page. */
  changeStyle: 'tint' | 'line' | 'off'
  /** The switch and tools in the corner of every page. */
  dockOn: boolean
  /** English pages open with Chinese under every paragraph. */
  pairEnglish: boolean
  /** The translation under a paragraph stays blurred until it is pointed at. */
  pairBlur: boolean
  /** Selecting a sentence translates it. */
  selectTranslate: boolean
  /** A button beside a text box that turns a Chinese draft into English. */
  writeHelp: boolean
  /** A second language under video subtitles. */
  subtitles: boolean
  /** Pages that are neither Chinese nor English. */
  foreignPages: ForeignChoice
  /** Dictionaries in use, first choice first. */
  dicts: string[]
  /** Swap Chinese and English explanations depending on how well a word is known. */
  dictAuto: boolean
  /** Dictionary websites offered as links. */
  webDicts: string[]
  /** Which generation of the page style these settings were saved with. */
  look: number
  /** Sites the reader never wants sent to any service. */
  localOnly: string[]
}
/** A sentence the reader really met, kept for the three-minute session. */
export interface Trace {
  at: number
  text: string
  source: string
  site: string
  words: string[]
}
export interface Provider {
  id: string
  name: string
  url: string
  key: string
  model: string
  enabled: boolean
  temperature: number
  timeout: number
  maxTokens: number
  tasks: Task[]
  dialect: 'openai' | 'anthropic' | 'gemini' | 'readweave'
}
export interface Config {
  providers: Provider[]
  routes: Partial<Record<Task, string>>
  usage: Record<string, { requests: number; failed: number; tokens: number }>
  webdav: { url: string; user: string; password: string }
}
export interface Context {
  text: string
  original?: string
  site?: string
  surface?: string
}
export interface Card extends Context {
  id: string
  word: string
  meaning: string
  kind: Kind
  sense: string
  phonetic: string
  tag: string
  created: number
  updated: number
  last: number
  due: number
  interval: number
  ease: number
  stability?: number
  difficulty?: number
  streak: number
  reviews: number
  misses: number
  lookups: number
  saved: boolean
  note: string
  skills: Partial<Record<Skill, [number, number]>>
  examples: Context[]
  pinned?: 'known' | 'learn'
}
export interface Daily {
  words: number
  english: number
  seconds: number
  lookups: number
  reviews: number
  right: number
  checks: number
  passed: number
  assisted: number
  domains: Record<string, number>
}
export interface Lesson {
  id: string
  title: string
  site: string
  paragraphs: string[]
  position: number
  notes: Record<string, string>
  savedAt: number
  sourceTab?: number
  protected?: boolean
  protectedLines?: number[]
}
export interface Message {
  role: 'user' | 'assistant'
  text: string
  at: number
}
export interface Probe {
  at: number
  band: number
  right: number
  total: number
  reading: number
  answers: { level: number; pass: boolean }[]
}
export type Feedback = 'verify' | 'difficult' | 'wrong' | 'easy'
export interface Data {
  schema: 1
  profile: Profile
  cards: Record<string, Card>
  days: Record<string, Daily>
  articles: Record<string, Lesson>
  corrections: Record<string, string>
  blocked: Record<string, string[]>
  included: Record<string, string[]>
  quality: Record<Feedback, number>
  chats: Message[]
  goalLog: string[]
  probes: Probe[]
  trail: Trace[]
  /** Day keys on which the three-minute session was finished. */
  drills: string[]
  changed: number
}
export interface Controls {
  global: boolean
  sites: string[]
  muted: string[]
}
export interface Entry {
  word: string
  lemma: string
  meaning: string
  phonetic: string
  english: string
  rank: number
  tags: string
  forms: string
  hint: string
  sense: string
  kind: Kind
  id: string
  known: number
  evidence: number
  saved: boolean
  example?: string
  collocations?: string
  roots?: string
  note?: string
  pinned?: string
  origin?: string
  /** What each dictionary the reader chose says, in their order. */
  sources?: { id: string; name: string; text: string }[]
}
export interface Mark {
  term?: string
  start: number
  end: number
  id: string
  power: number
  why: string
}
/** An English stretch in a rewritten line and the Chinese it replaced. */
export interface Piece {
  start: number
  end: number
  source: string
}
export interface Line {
  source: string
  text: string
  marks: Mark[]
  pieces?: Piece[]
  /** A slower engine can probably say more of this in English. */
  better?: boolean
  reason: string
  protected: boolean
  notice?: string
}
export interface PageInfo {
  active: boolean
  scope: Scope
  allowed: boolean
  site: string
  title: string
  privacy: boolean
  excluded: boolean
  status: string
  count: number
  markers: number
  /** Places on the page that now read differently. */
  changed: number
  /** Switched off here, with the switch still on the page. */
  resting: boolean
  /** The page's language when it is neither Chinese nor English. */
  tongue?: string
  /** Why a page in another language cannot be shown yet. */
  missing?: string
  /** Sentences of a page in another language are being translated right now. */
  busy?: boolean
}
export function coachSource({
  tabId,
  url,
  lesson,
  focus,
}: {
  tabId?: number
  url?: string
  lesson?: Lesson
  focus?: { entry?: Entry; context: Context; selection?: string }
}) {
  const source = focus?.selection || focus?.context.text || lesson?.paragraphs[lesson.position] || ''
  const article = lesson?.paragraphs.join('\n').slice(0, 6000) || ''
  const identity = JSON.stringify([
    tabId,
    url,
    lesson?.sourceTab,
    lesson?.id,
    lesson?.site,
    lesson?.title,
    article,
    focus?.entry?.word,
    focus?.selection,
    focus?.context.original,
    source,
  ])
  return { source, article, identity }
}
export const letters = 'A-Za-zÀ-ÖØ-öø-ÿ'
export const wordPattern = new RegExp(`[${letters}]+(?:['’-][${letters}]+)*`, 'g')
export const wordsIn = (text: string) => text.match(wordPattern) || []
export const dayMs = 86_400_000
export const clamp = (value: number, low = 0, high = 1) => Math.max(low, Math.min(high, value))
export function dayKey(stamp = Date.now()) {
  const date = new Date(stamp)
  return new Date(stamp - date.getTimezoneOffset() * 60000).toISOString().slice(0, 10)
}
/** Study mode asks for half as much again, unless the reader chose a share for it. */
export const studyFrom = (share: number) => Math.min(1, Math.round(share * 1500) / 1000)
export function levelDefaults(level: number) {
  const index = clamp(Math.round(level), 0, 6)
  const languageShare = [0.08, 0.12, 0.16, 0.2, 0.35, 0.6, 0.9][index]
  return {
    level: index,
    languageShare,
    studyShare: studyFrom(languageShare),
    lexical: ranks[index],
    syntax: 0.1 + index * 0.14,
    span: 0.12 + index * 0.14,
    aid: 0.96 - index * 0.12,
  }
}
/**
 * The share of a mixed page to turn into English right now. Full English does not go through here; while its
 * translator is missing, pages are mixed as in study mode.
 */
export const shareOf = (profile: Profile) =>
  clamp(profile.mode === 'daily' ? profile.languageShare : profile.studyShare, 0.04, 1)
export function initial(): Data {
  return {
    schema: 1,
    profile: {
      ...levelDefaults(3),
      initialized: false,
      goals: ['独立阅读'],
      aim: '',
      interests: [],
      voice: {
        accent: 'en-US',
        voice: '',
        rate: 0.95,
        lookup: false,
        hover: false,
        repeat: 1,
        pause: 0.55,
        adaptive: true,
        shadow: false,
        autoRead: false,
        remote: false,
      },
      theme: 'auto',
      markStyle: 'thread',
      dock: 'right',
      recallGoal: 0.9,
      reader: { size: 20, leading: 1.9, width: 680, face: 'serif', tone: 'auto' },
      interfaceText: true,
      originalOnly: false,
      hoverHints: true,
      privateMode: false,
      excluded: [],
      checks: true,
      rewards: true,
      coachMemory: true,
      remotePages: false,
      autoReview: true,
      mode: 'daily',
      rewriteUnit: 'auto',
      fullChinese: 'hover',
      autoTune: true,
      autoCollect: true,
      dailyDrill: true,
      simplifyEnglish: true,
      changeStyle: 'line',
      dockOn: true,
      pairEnglish: false,
      pairBlur: false,
      selectTranslate: true,
      writeHelp: true,
      subtitles: true,
      foreignPages: 'auto',
      dicts: ['zh', 'en'],
      dictAuto: true,
      webDicts: ['cambridge', 'youdao'],
      look: 2,
      localOnly: [],
    },
    cards: {},
    days: {},
    articles: {},
    corrections: {},
    blocked: {},
    included: {},
    quality: { verify: 0, difficult: 0, wrong: 0, easy: 0 },
    chats: [],
    goalLog: [],
    probes: [],
    trail: [],
    drills: [],
    changed: 0,
  }
}
export function emptyConfig(): Config {
  return { providers: [], routes: {}, usage: {}, webdav: { url: '', user: '', password: '' } }
}
export function emptyDay(): Daily {
  return {
    words: 0,
    english: 0,
    seconds: 0,
    lookups: 0,
    reviews: 0,
    right: 0,
    checks: 0,
    passed: 0,
    assisted: 0,
    domains: {},
  }
}
export function daily(data: Data) {
  return (data.days[dayKey()] ??= emptyDay())
}
export function safeKey(key: string) {
  return !!key && !['__proto__', 'constructor', 'prototype'].includes(key)
}
export function normalize(term: string) {
  return term.trim().toLowerCase().replace(/[’‘]/g, "'").replace(/\s+/g, ' ')
}
export function cardId(term: string, sense = '') {
  return `w:${normalize(term).slice(0, 125)}${sense ? '|' + sense.slice(0, 50) : ''}`
}
export function hash(text: string) {
  let code = 2166136261
  for (const char of text) code = Math.imul(code ^ char.charCodeAt(0), 16777619)
  return (code >>> 0).toString(36)
}
export function isExcluded(site: string, profile: Profile) {
  return profile.excluded.some((domain) => domain && (site === domain || site.endsWith('.' + domain)))
}
export function contextOnly(context: Context): Context {
  const clean = (value = '') =>
    value
      .replace(/\b\S+@\S+\.\S+|https?:\/\/\S+|\d[\d -]{7,}\d/gi, '[…]')
      .trim()
      .slice(0, 420)
  return {
    text: clean(context.text),
    original: context.original ? clean(context.original) : undefined,
    site: context.site?.slice(0, 140),
    surface: context.surface?.slice(0, 125),
  }
}
export function newCard(entry: Partial<Entry> & { word: string }, context: Context, now = Date.now()): Card {
  const word = (entry.lemma || entry.word).trim().slice(0, 125).trimEnd()
  const snippet = contextOnly(context)
  return {
    id: cardId(word, entry.sense),
    word,
    meaning: (entry.meaning || '').slice(0, 520),
    kind: entry.kind || '单词',
    sense: entry.sense || '',
    phonetic: entry.phonetic || '',
    tag: entry.tags || '',
    ...snippet,
    created: now,
    updated: now,
    last: 0,
    due: now,
    interval: 0,
    ease: 2.25,
    streak: 0,
    reviews: 0,
    misses: 0,
    lookups: 0,
    saved: true,
    note: '',
    skills: {},
    examples: snippet.text ? [snippet] : [],
  }
}
export function ensureCard(data: Data, entry: Entry, context: Context, save = true) {
  const draft = newCard(entry, { ...context, surface: entry.word })
  const card = (data.cards[draft.id] ??= draft)
  if (card === draft) card.saved = save
  if (save) card.saved = true
  if (!card.meaning) card.meaning = draft.meaning
  if (draft.text && !card.examples.some((item) => item.text === draft.text)) {
    card.examples = [...card.examples.slice(-5), draft.examples[0]]
    if (!card.text) Object.assign(card, contextOnly(context))
  }
  card.updated = Date.now()
  return card
}
// FSRS-5 with its published default weights. Stability is the number of days until recall falls to 90%.
const weights = [
  0.40255, 1.18385, 3.173, 15.69105, 7.1949, 0.5345, 1.4604, 0.0046, 1.54575, 0.1192, 1.01925, 1.9395, 0.11,
  0.29605, 2.2698, 0.2315, 2.9898, 0.51655, 0.6621,
]
const curve = 19 / 81
const startDifficulty = (rating: number) => clamp(weights[4] - Math.exp(weights[5] * (rating - 1)) + 1, 1, 10)
export function recallAfter(days: number, stability: number) {
  return Math.pow(1 + (curve * Math.max(0, days)) / Math.max(0.01, stability), -0.5)
}
function memoryOf(card: Card) {
  // Cards reviewed before 0.3.0 only carry an interval and an ease factor.
  return {
    stability: card.stability || Math.max(0.1, card.interval),
    difficulty: card.difficulty || clamp(10 - ((card.ease - 1.35) / 1.9) * 9, 1, 10),
  }
}
export function schedule(card: Card, grade: Grade, now = Date.now(), goal = 0.9) {
  const rating = grade + 1
  let stability: number, difficulty: number
  if (!card.reviews) {
    stability = weights[grade]
    difficulty = startDifficulty(rating)
  } else {
    const memory = memoryOf(card)
    const days = Math.max(0, now - card.last) / dayMs
    const recall = recallAfter(days, memory.stability)
    const drift = memory.difficulty - (weights[6] * (rating - 3) * (10 - memory.difficulty)) / 9
    difficulty = clamp(weights[7] * startDifficulty(4) + (1 - weights[7]) * drift, 1, 10)
    if (days < 0.5) stability = memory.stability * Math.exp(weights[17] * (rating - 3 + weights[18]))
    else if (grade === 0)
      stability = Math.min(
        memory.stability,
        weights[11] *
          Math.pow(memory.difficulty, -weights[12]) *
          (Math.pow(memory.stability + 1, weights[13]) - 1) *
          Math.exp(weights[14] * (1 - recall)),
      )
    else
      stability =
        memory.stability *
        (1 +
          Math.exp(weights[8]) *
            (11 - memory.difficulty) *
            Math.pow(memory.stability, -weights[9]) *
            (Math.exp(weights[10] * (1 - recall)) - 1) *
            (grade === 1 ? weights[15] : grade === 3 ? weights[16] : 1))
    stability = clamp(stability, 0.1, 36500)
  }
  const target = (stability / curve) * (Math.pow(clamp(goal, 0.8, 0.97), -2) - 1)
  // A stable per-card spread keeps words saved on the same day from always returning together.
  const spread = target < 3 ? 1 : 0.95 + (Number.parseInt(hash(card.id + card.reviews), 36) % 100) / 1000
  const days = Math.round(clamp(target * spread, 1, 720))
  const interval =
    grade === 0
      ? 5 / 1440
      : grade === 1
        ? card.interval < 1
          ? 30 / 1440
          : Math.max(1, Math.min(days, Math.round(card.interval)))
        : grade === 3
          ? Math.max(3, days)
          : days
  return { interval, stability, difficulty }
}
export function retention(card: Card, now = Date.now()) {
  if (card.pinned === 'known') return 1
  if (card.pinned === 'learn') return 0.12
  const results = Object.values(card.skills)
  const successes = results.reduce((total, pair) => total + pair[0], 0)
  const attempts = results.reduce((total, pair) => total + pair[1], 0)
  if (!attempts) return clamp(0.34 - card.lookups * 0.045, 0.09, 0.34)
  const recall = recallAfter((now - card.last) / dayMs, memoryOf(card).stability)
  return clamp(
    (((successes + 1) / (attempts + 2)) * 0.68 + 0.32 * (1 - Math.exp(-card.streak * 0.74))) * recall,
    0.03,
    0.99,
  )
}
export function adjust(
  profile: Profile,
  direction: number,
  axis: 'vocab' | 'syntax' | 'input' | 'support' | 'all',
) {
  if (axis === 'vocab' || axis === 'all')
    profile.lexical = clamp(Math.round(profile.lexical * Math.exp(direction * 0.048)), 100, 50000)
  if (axis === 'syntax' || axis === 'all') profile.syntax = clamp(profile.syntax + direction * 0.023, 0.04, 1)
  if (axis === 'input' || axis === 'all') {
    profile.languageShare = clamp(profile.languageShare + direction * 0.023, 0.04, 1)
    profile.studyShare = clamp(profile.studyShare + direction * 0.035, 0.04, 1)
  }
  if (axis === 'syntax' || axis === 'all') profile.span = clamp(profile.span + direction * 0.018, 0.06, 1)
  if (axis === 'support' || axis === 'all') profile.aid = clamp(profile.aid - direction * 0.025, 0.04, 1)
}
/** What reviews and tests suggest. The reader's own settings come first. */
export function tune(profile: Profile, direction: number, axis: 'vocab' | 'syntax' | 'input' | 'support') {
  if (profile.autoTune) adjust(profile, direction, axis)
}
export function feedback(data: Data, type: Feedback) {
  data.quality[type]++
  if (type === 'easy' || type === 'difficult') adjust(data.profile, type === 'easy' ? 1 : -1, 'all')
}
export function gradeCard(
  data: Data,
  card: Card,
  grade: Grade,
  skill: Skill,
  verified = false,
  now = Date.now(),
) {
  const passed = grade >= 2
  const next = schedule(card, grade, now, data.profile.recallGoal)
  if (!passed && skill === 'read' && card.pinned === 'known') card.pinned = undefined
  const pair = (card.skills[skill] ??= [0, 0])
  pair[1]++
  if (passed) pair[0]++
  card.reviews++
  card.streak = passed ? card.streak + 1 : 0
  card.misses += passed ? 0 : 1
  card.ease = clamp(card.ease + [-0.24, -0.12, 0.02, 0.16][grade], 1.35, 3.25)
  Object.assign(card, next)
  card.last = card.updated = now
  card.due = now + Math.round(card.interval * dayMs)
  card.saved = true
  const today = daily(data)
  today.reviews++
  if (passed) today.right++
  if (verified) {
    today.checks++
    if (passed) today.passed++
  }
  if (skill === 'read' || skill === 'recall' || skill === 'sentence') {
    const delta = (passed ? 0.32 : -0.7) * (verified ? 1 : 0.4)
    tune(data.profile, delta, card.kind === '语法' || skill === 'sentence' ? 'syntax' : 'vocab')
    tune(data.profile, delta, 'support')
    if (verified) tune(data.profile, delta, 'input')
  }
}
/** Keeps a few sentences per day from pages the reader really read. */
export function recordTrail(data: Data, items: Trace[], now = Date.now()) {
  const known = new Set(data.trail.map((item) => item.source))
  const fresh = items.filter((item) => {
    if (!item.text || !item.words.length || known.has(item.source)) return false
    known.add(item.source)
    return true
  })
  data.trail = [...data.trail, ...fresh].filter((item) => now - item.at < dayMs * 3).slice(-90)
}
export function dueCards(data: Data, now = Date.now()) {
  return Object.values(data.cards)
    .filter((card) => card.saved && card.pinned !== 'known' && card.due <= now)
    .sort((first, second) => first.due - second.due || second.misses - first.misses)
}
export function assessmentBand(answers: Probe['answers']) {
  const scores = levels.map((_, band) =>
    answers.reduce(
      (loss, item) =>
        loss + Math.pow(0.27 + 0.68 / (1 + Math.exp((item.level - band - 0.2) * 1.9)) - Number(item.pass), 2),
      0,
    ),
  )
  return scores.indexOf(Math.min(...scores))
}
export function recordProbe(data: Data, answers: Probe['answers']) {
  if (
    !Array.isArray(answers) ||
    answers.length !== 8 ||
    answers.some(
      (item) =>
        !Number.isInteger(item.level) || item.level < 0 || item.level > 6 || typeof item.pass !== 'boolean',
    )
  )
    throw Error('请完成八道阅读题')
  const right = answers.filter((item) => item.pass).length
  const today = daily(data)
  today.checks += answers.length
  today.passed += right
  const reading = Object.values(data.days).reduce((sum, day) => sum + day.english, 0)
  const band = assessmentBand(answers),
    previous = data.probes.at(-1)
  if (previous && reading - previous.reading >= 200 && Date.now() - previous.at >= dayMs) {
    const direction = clamp((ranks[band] - data.profile.lexical) / Math.max(data.profile.lexical, 1), -1, 1)
    tune(data.profile, direction, 'vocab')
    tune(data.profile, direction, 'syntax')
    tune(data.profile, direction, 'input')
  }
  data.probes = [
    ...data.probes.slice(-99),
    { at: Date.now(), band, right, total: answers.length, reading, answers },
  ]
}
export function nextPractice(data: Data) {
  const cards = Object.values(data.cards).filter((card) => card.saved && card.pinned !== 'known')
  const today = data.days[dayKey()] || emptyDay()
  const recent = cards
    .filter((card) => card.misses && card.streak < 2)
    .sort((first, second) => second.misses - first.misses)
  const topic = data.profile.goals[0] || '独立阅读'
  const focus = recent.slice(0, 3).map((card) => card.word)
  const days = Object.keys(data.days).sort().slice(-7)
  const active = days.filter((date) => data.days[date].english).length
  const rate = days.reduce((sum, date) => sum + data.days[date].english, 0) / Math.max(1, active)
  const quota =
    Math.round(
      clamp(rate ? rate * (today.lookups > 5 ? 0.86 : 1.05) : data.profile.level * 45 + 75, 60, 2600) / 10,
    ) * 10
  const last = data.probes.at(-1)
  const newWords = Object.values(data.days).reduce((sum, day) => sum + day.english, 0) - (last?.reading || 0)
  const assessment = !last || (Date.now() - last.at >= dayMs * 7 && newWords >= quota * 2)
  return { topic, focus, quota, assessment, newWords }
}
export function recordExposure(
  data: Data,
  info: { english: number; words: number; seconds: number; domain: string },
) {
  const today = daily(data)
  today.english += clamp(info.english, 0, 20000)
  today.words += clamp(info.words, 0, 40000)
  today.seconds += clamp(info.seconds, 0, 60)
  if (safeKey(info.domain) && info.english)
    today.domains[info.domain] = (today.domains[info.domain] || 0) + info.english
}
export function topicAffinity(data: Data, topic: string) {
  const recent = Object.keys(data.days).sort().slice(-14)
  let total = 0,
    subset = 0
  for (const date of recent) {
    const day = data.days[date]
    total += day.english
    subset += day.domains[topic] || 0
  }
  return clamp(subset / Math.max(350, total))
}
export function relatedCards(data: Data, card: Card) {
  const words = (text: string) =>
    new Set((text.toLowerCase().match(/[a-z]+(?:['’-][a-z]+)*/g) || []).filter((word) => word.length >= 4))
  const terms = words(card.word + ' ' + card.text)
  const site = card.site
  const results = []
  for (const candidate of Object.values(data.cards)) {
    if (candidate.id === card.id || !candidate.saved) continue
    let reason = '',
      score = 0
    if (normalize(candidate.word) === normalize(card.word)) {
      reason = '同词异义'
      score = 10
    } else if (candidate.text && card.text === candidate.text) {
      reason = '同一原句'
      score = 8
    } else if (
      terms.has(normalize(candidate.word)) ||
      words(candidate.word + ' ' + candidate.text).has(normalize(card.word))
    ) {
      reason = '表达相关'
      score = 6
    } else if (site && candidate.site === site) {
      reason = '同一来源'
      score = 2
    }
    if (score) results.push({ card: candidate, score, reason })
  }
  return results
    .sort((first, second) => second.score - first.score || second.card.updated - first.card.updated)
    .slice(0, 6)
}
export function summary(data: Data) {
  const days = Object.entries(data.days).sort(([first], [second]) => first.localeCompare(second))
  const totals = emptyDay()
  for (const [, day] of days) {
    for (const field of [
      'english',
      'words',
      'seconds',
      'lookups',
      'reviews',
      'right',
      'checks',
      'passed',
      'assisted',
    ] as const)
      totals[field] += day[field] || 0
  }
  const saved = Object.values(data.cards).filter((card) => card.saved)
  const strong = saved.filter((card) => card.reviews >= 3 && card.streak >= 2 && retention(card) > 0.73)
  return { totals, days, saved, strong, due: dueCards(data) }
}
export function sensitive(text: string) {
  return /(?:\d[ -]?){8,}|[^\s@]+@[^\s@]+\.[^\s@]+|\b(?:password|access[_ -]?token|api[_ -]?key|bearer\s+|authentication code|one.time code|secret key|otp|verification code|security code)\b|验证码|密码|密钥|身份证|银行卡|支付码|收款码|账户余额|信用卡|登录凭证|私钥|\bsk-[\w-]{12,}/i.test(
    text,
  )
}
export function domainOf(text: string) {
  const topics: Record<string, RegExp> = {
    科技: /software|algorithm|server|code|computer|robot|technology|data|模型|软件|代码|人工智能|技术|开源|算法/i,
    经济金融: /econom|inflation|market|bank|trade|stock|fiscal|银行|经济|市场|贸易|美元|投资/i,
    旅行: /flight|hotel|travel|visit|airline|journey|航班|旅行|景点|出行|酒店/i,
    学术写作: /research|study|evidence|science|according|analysis|研究|论文|证据|学术/i,
    职场: /meeting|business|colleague|project|company|会议|工作|项目|同事|公司/i,
  }
  return Object.keys(topics).find((key) => topics[key].test(text)) || '日常交流'
}
export function sentences(text: string) {
  return Array.from(
    text.matchAll(/[^。！？!?\n]+?(?:[。！？!?]+|\.+(?=\s|$)|(?=\n|$))|\n+/g),
    (match) => match[0],
  ).filter(Boolean)
}
export function changes(before: string, after: string) {
  const parts = (text: string) =>
    text.match(/[a-zA-Z0-9À-ÖØ-öø-ÿ]+(?:['’-][a-zA-Z0-9À-ÖØ-öø-ÿ]+)*|\s+|[^\s]/gu) || []
  const left = parts(before),
    right = parts(after)
  if (left.length * right.length > 120000) return [{ text: after, changed: true }]
  const table = Array.from({ length: left.length + 1 }, () => new Uint16Array(right.length + 1))
  for (let row = 1; row <= left.length; row++)
    for (let col = 1; col <= right.length; col++)
      table[row][col] =
        left[row - 1] === right[col - 1]
          ? table[row - 1][col - 1] + 1
          : Math.max(table[row - 1][col], table[row][col - 1])
  let row = left.length,
    col = right.length
  const output: { text: string; changed: boolean }[] = []
  while (col > 0) {
    const same = row > 0 && left[row - 1] === right[col - 1]
    if (!same && row && table[row - 1][col] > table[row][col - 1]) {
      row--
      continue
    }
    if (same) row--
    const text = right[--col]
    if (output.length && output[0].changed === !same) output[0].text = text + output[0].text
    else output.unshift({ text, changed: !same })
  }
  return output
}
export function counts(text: string) {
  const english = wordsIn(text).length
  return { english, words: english + (text.match(/[\u3400-\u9fff]/g)?.length || 0) }
}
export function compareDictation(expected: string, heard: string) {
  const split = (text: string) => text.trim().split(/\s+/).filter(Boolean)
  const plain = (word: string) => normalize(word).replace(/[.,?!;:"“”()]/g, '')
  const target = split(expected),
    answer = split(heard).slice(0, 1200)
  const table = Array.from({ length: target.length + 1 }, () => new Uint16Array(answer.length + 1))
  for (let row = target.length - 1; row >= 0; row--)
    for (let col = answer.length - 1; col >= 0; col--)
      table[row][col] =
        plain(target[row]) === plain(answer[col])
          ? table[row + 1][col + 1] + 1
          : Math.max(table[row + 1][col], table[row][col + 1])
  let col = 0
  const words = target.map((word, row) => {
    while (
      col < answer.length &&
      plain(word) !== plain(answer[col]) &&
      table[row][col + 1] > table[row + 1][col]
    )
      col++
    const right = col < answer.length && plain(word) === plain(answer[col])
    if (right) col++
    return { word, right }
  })
  return {
    words,
    right: words.filter((item) => item.right).length,
    exact: table[0][0] === target.length && target.length === answer.length,
  }
}
export function upcoming(data: Data, days = 14, now = Date.now()) {
  const counts = Array.from({ length: days }, () => 0)
  const start = new Date(now).setHours(0, 0, 0, 0)
  for (const card of Object.values(data.cards)) {
    if (!card.saved || card.pinned === 'known') continue
    const day = Math.max(0, Math.floor((card.due - start) / dayMs))
    if (day < days) counts[day]++
  }
  return counts
}
export function span(days: number) {
  const minutes = Math.round(days * 1440)
  if (minutes < 60) return `${Math.max(1, minutes)} 分钟`
  if (days < 1) return `${Math.round(days * 24)} 小时`
  if (days < 60) return `${Math.round(days)} 天`
  return days < 365 ? `${Math.round(days / 30)} 个月` : `${(days / 365).toFixed(1)} 年`
}
export const exams: Record<string, string> = {
  zk: '中考',
  gk: '高考',
  cet4: '四级',
  cet6: '六级',
  ky: '考研',
  ielts: '雅思',
  toefl: '托福',
  gre: 'GRE',
}
