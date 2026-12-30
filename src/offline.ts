import {
  cardId,
  clamp,
  domainOf,
  normalize,
  retention,
  safeKey,
  dueCards,
  hash,
  shareOf,
  sensitive,
  topicAffinity,
  wordPattern,
  wordsIn,
  type Data,
  type Entry,
  type Line,
  type Mark,
  type Piece,
  type Profile,
} from './model.ts'
import {
  properNames,
  applyUnits,
  chooseUnits,
  clauseStart,
  clauses,
  findNegation,
  findUnits,
  hanCount,
  interfaceText,
  weighty,
  type Phrases,
  type Unit,
} from './compose.ts'
import type { Woven } from './foreign.ts'
import { untag, type Shape } from './tongue.ts'
import { extraChunks } from './phrases.ts'
import { extraSimplifications } from './simplifications.ts'

const chunks = `
人工智能|artificial intelligence
机器学习|machine learning
深度学习|deep learning
自然语言处理|natural language processing
数据分析|data analysis
数据科学|data science
个人信息|personal information
个人隐私|personal privacy
信息安全|information security
搜索引擎|search engines
开源软件|open-source software
用户体验|user experience
社交媒体|social media
智能手机|smartphones
操作系统|operating systems
虚拟现实|virtual reality
技术创新|technological innovation
科学研究|scientific research
研究表明|Research shows that
研究人员|researchers
气候变化|climate change
全球变暖|global warming
空气质量|air quality
环境保护|environmental protection
自然资源|natural resources
可持续发展|sustainable development
可再生能源|renewable energy
太阳能|solar energy
太阳系|the solar system
咖啡豆|coffee beans
咖啡机|coffee machine
咖啡杯|coffee cup
英语课|English class
英语老师|English teacher
英语水平|English proficiency
科学家|scientists
教育系统|the education system
历史学家|historians
信息技术|information technology
公共交通|public transport
公共服务|public services
经济增长|economic growth
经济发展|economic development
金融市场|financial markets
市场需求|market demand
通货膨胀|inflation
国际贸易|international trade
货币政策|monetary policy
利率|interest rates
消费者|consumers
供应链|supply chains
生活成本|the cost of living
生活质量|quality of life
生活方式|lifestyle
文化差异|cultural differences
传统文化|traditional culture
日常生活|daily life
日常工作|daily work
工作效率|productivity
工作压力|work stress
远程办公|remote work
工作经验|work experience
团队合作|teamwork
时间管理|time management
长期目标|long-term goals
解决方案|solutions
截止日期|the deadline
就业机会|job opportunities
面试技巧|interview skills
职业发展|career development
高等教育|higher education
在线课程|online courses
阅读理解|reading comprehension
阅读能力|reading skills
学习习惯|study habits
语言学习|language learning
学习英语|learning English
英语学习|English learning
词汇量|vocabulary size
外语|foreign languages
母语|native language
英语|English
中文|Chinese
互联网|the Internet
新闻报道|news reports
天气预报|the weather forecast
恶劣天气|bad weather
航班延误|flight delays
旅行计划|travel plans
旅游景点|tourist attractions
免费续杯|free refills
咖啡店|coffee shop
咖啡馆|café
咖啡|coffee
下午茶|afternoon tea
一杯水|a glass of water
一杯咖啡|a cup of coffee
身体健康|physical health
心理健康|mental health
健康饮食|a healthy diet
睡眠质量|sleep quality
户外活动|outdoor activities
运动员|athletes
好消息|good news
坏消息|bad news
大自然|nature
竞争力|competitiveness
创造力|creativity
想象力|imagination
好奇心|curiosity
自信心|self-confidence
责任感|a sense of responsibility
安全感|a sense of security
幸福感|a sense of happiness
注意力|attention
耐心|patience
知识|knowledge
友谊|friendship
幸福|happiness
教育|education
科学|science
音乐|music
历史|history
艺术|art
文化|culture
数学|mathematics
交通|transportation
健康|health
信息|information
经验|experience
证据|evidence
能源|energy
食物|food
空气|air
阳光|sunlight
早餐|breakfast
午餐|lunch
晚餐|dinner
大雨|heavy rain
暴雨|a rainstorm
大雾|thick fog
大海|the sea
海洋|the ocean
地球|Earth
宇宙|the universe
太阳|the sun
月亮|the moon
春天|spring
夏天|summer
秋天|autumn
冬天|winter
昨天晚上|last night
今天早上|this morning
下个星期|next week
上个星期|last week
很久以前|a long time ago
越来越多的人|more and more people
在很多情况下|in many cases
与此同时|at the same time
例如|for example
从长远来看|in the long run
换句话说|in other words
总的来说|in general
另一方面|on the other hand
事实上|in fact
最重要的是|most importantly
在我看来|in my opinion
毫无疑问|without a doubt
在未来|in the future
在过去|in the past
我昨晚熬夜了|I stayed up late last night
我昨晚熬夜了，所以今天感觉特别累|I stayed up late last night, so I feel really tired today
我今天很累|I feel tired today
所以今天感觉特别累|so I feel really tired today
会议被推迟了|The meeting was postponed
会议延期了|The meeting was postponed
比赛取消了|The match was called off
今天的天气很好|The weather is nice today
我喜欢读书|I enjoy reading
我喜欢阅读|I enjoy reading
我喜欢喝咖啡|I like drinking coffee
我正在学习英语|I am learning English
这家咖啡店周末提供免费续杯|This coffee shop offers free refills on weekends
`
  .trim()
  .split('\n')
  .map((row) => row.split('|'))
  .concat(extraChunks)
  .sort((first, second) => second[0].length - first[0].length)
const chunkEnglish = new Map<string, string>()
const chunkGloss = new Map<string, string>()
for (const chunk of chunks) {
  const [source, english] = chunk
  if (!chunkEnglish.has(source)) chunkEnglish.set(source, english)
  if (!chunkGloss.has(normalize(english))) chunkGloss.set(normalize(english), source)
}

const phrases: Phrases = {
  get: (source) => chunkEnglish.get(source),
  longest: Math.max(...chunks.map(([source]) => source.length)),
}

const simplifications = new Map([
  ['owing to', 'because of'],
  ['adverse weather conditions', 'bad weather'],
  ['in the event that', 'if'],
  ['in order to', 'to'],
  ['a large number of', 'many'],
  ['prior to', 'before'],
  ['at the present time', 'now'],
  ['in spite of the fact that', 'although'],
  ['on a daily basis', 'every day'],
  ['as a consequence of', 'because of'],
  ['due to the fact that', 'because'],
  ['at this point in time', 'now'],
  ['with the exception of', 'except for'],
  ['subsequently', 'later'],
  ['approximately', 'about'],
  ['numerous', 'many'],
  ['commenced', 'started'],
  ['utilized', 'used'],
  ['purchased', 'bought'],
  ['postponed', 'put off'],
  ...extraSimplifications,
])
const simpleExpression = new RegExp(
  `(?<![\\p{L}\\p{N}_'’/-]|\\w\\.)(${[...simplifications.keys()].join('|')})(?![\\p{L}\\p{N}_'’/-]|\\.\\w)`,
  'giu',
)
const idioms = new Set(
  'as a result|in order to|in fact|at the same time|on the other hand|be interested in|because of|in spite of|call off|put off|carry out|take part in|take care of|pay attention to|make a difference|look forward to|deal with|give up|look up|turn out|depend on|find out|take off|run out of|go through|figure out|focus on|work out|break down|set up|come up with|make use of|as well as|as soon as|so that|rather than|in addition to|according to|instead of|even though|for example|sustainable development|climate change|artificial intelligence|machine learning|social media|free refills|stay up late|in the long run|economic growth|at least|no longer|keep in mind'.split(
    '|',
  ),
)
const fixedPhrases = new Set(idioms)
for (const [, english] of chunks) {
  if (english.includes(' ') && !clauseStart.test(english)) fixedPhrases.add(normalize(english))
}
const phraseWidths = new Map<string, number>()
for (const term of fixedPhrases) {
  const words = term.split(' ')
  phraseWidths.set(words[0], Math.max(words.length, phraseWidths.get(words[0]) || 0))
}
const ignored = new Set(
  'a an the it you he his him her she they them me my we our their that this these those of in to on at for all from out so too but and or with by into up as if why who where when what how had has have been being is was were are be will shall do does did may can could would should not no yes your its than just also there here which very more much don t s ve re m d ll'.split(
    ' ',
  ),
)
const senses: Record<string, [RegExp, string, string, string][]> = {
  bank: [
    [/river|water|stream|fish|lake|shore|boat/i, '河岸', '河岸；岸边', 'the land beside a river'],
    [
      /money|finance|loan|cash|interest|account|deposit|credit|central/i,
      '金融',
      '银行',
      'a place that looks after money',
    ],
  ],
  run: [
    [
      /\b(?:business(?:es)?|offices?|compan(?:y|ies)|shops?|stores?|teams?)\b/i,
      '经营',
      '经营；管理',
      'to manage a business',
    ],
    [
      /\b(?:code|programs?|computers?|apps?|applications?|software)\b/i,
      '运行',
      '运行程序',
      'to make a program work',
    ],
    [/\b(?:races?|miles?|parks?|marathons?)\b/i, '跑步', '跑；跑步', 'to move quickly on foot'],
  ],
  interest: [
    [/loan|rate|bank|money|annual/i, '利息', '利息；利率中的利息', 'the cost of borrowing money'],
    [/art|hobby|show|keen|personal/i, '兴趣', '兴趣', 'a desire to know more'],
  ],
  match: [
    [/game|football|team|play|weather|cancel|tennis/i, '比赛', '体育比赛', 'a game between players or teams'],
  ],
  charge: [
    [/battery|phone|device/i, '充电', '给设备充电', 'to put energy into a battery'],
    [/cost|fee|ticket|amount|pay/i, '费用', '收费；费用', 'money you pay for a service'],
  ],
  delay: [[/flight|airline|train|trip/i, '交通延误', '延误；晚点', 'to make a journey start later']],
  'take off': [
    [/plane|flight|aircraft|airport/i, '起飞', '起飞', 'to leave the ground'],
    [/coat|shirt|shoes|jacket/i, '脱下', '脱下', 'to remove clothing'],
  ],
}
const supplements: Record<string, [string, string, string, string, string?]> = {
  sustainable: [
    '可持续的；能长期维持的',
    'able to continue for a long time',
    'We need a sustainable way to travel.',
    'sustainable development · sustainable energy',
    'sustain（维持） + -able（能…的）',
  ],
  postpone: [
    '推迟；延期',
    'to move something to a later time',
    'We postponed the picnic until Sunday.',
    'postpone a meeting · postpone doing something',
    'post-（后） + ponere（放置，拉丁语）',
  ],
  'call off': [
    '取消',
    'to decide that something will not happen',
    'They called off the game because of rain.',
    'call off a meeting · call it off',
  ],
  'free refills': [
    '免费续杯',
    'more of a drink at no extra cost',
    'The café offers free refills.',
    'offer free refills',
  ],
  'stay up late': [
    '熬夜',
    'to go to bed later than usual',
    'I stayed up late to finish my book.',
    'stay up late studying',
  ],
  'machine learning': [
    '机器学习',
    'how computers learn patterns from examples',
    'Machine learning can help us sort photos.',
    'machine learning systems',
  ],
  'artificial intelligence': [
    '人工智能',
    'computer systems doing tasks that usually need human thinking',
    'She studies artificial intelligence.',
    'artificial intelligence research',
  ],
  'climate change': [
    '气候变化',
    'long-term changes in the weather of the planet',
    'Climate change affects farms.',
    'address climate change',
  ],
  independent: [
    '独立的；自主的',
    'able to do things without help',
    'She became an independent reader.',
    'independent research · independent of',
    'in-（不） + depend（依靠） + -ent（形容词后缀）',
  ],
}
type Index = Record<string, [number, string, string]>
type Row = [string, string, string, number, string, string, string]
let ranked: Promise<Index> | undefined
let known: Index | undefined
const buckets = new Map<string, Promise<Record<string, Row>>>()
const dictionary = (part: string) =>
  fetch(chrome.runtime.getURL(`dictionary/${part}.json`)).then((response) => response.json())
const loadIndex = () =>
  (ranked ??= dictionary('index').then((entries) => (known = Object.setPrototypeOf(entries, null) as Index)))
export const warmUp = () => void loadIndex().catch(() => {})
async function row(key: string): Promise<Row | undefined> {
  if (!/^[a-z]/.test(key) || !safeKey(key)) return
  const part = `${key.charCodeAt(0) - 97}-${(key.charCodeAt(1) || 0) % 8}`
  if (!buckets.has(part)) {
    if (buckets.size >= 16) buckets.delete(buckets.keys().next().value!)
    buckets.set(part, dictionary(part))
  }
  const entries = await buckets.get(part)!
  return Object.hasOwn(entries, key) ? entries[key] : undefined
}
function lemmaOf(key: string, index: Index) {
  const first = key.split(' ')[0]
  const base = /^(am|is|are|was|were)$/.test(first) ? 'be' : index[first]?.[1] || first
  const term = base + key.slice(first.length)
  return first === key || idioms.has(term) ? term : key
}
function senseOf(key: string, text: string) {
  return Object.hasOwn(senses, key) ? senses[key].find((option) => option[0].test(text)) : undefined
}
export async function lookup(word: string, text: string, data: Data): Promise<Entry> {
  const index = await loadIndex()
  const key = normalize(word).slice(0, 125)
  const raw = (await row(key)) || (await row(key.normalize('NFD').replace(/[\u0300-\u036f]/g, '')))
  const lemma = raw?.[6] || lemmaOf(key, index)
  const base = lemma !== key ? await row(lemma) : raw
  const selected = senseOf(lemma, text)
  const sense = selected?.[1] || ''
  const id = cardId(lemma, sense)
  const card = data.cards[id]
  const extra = Object.hasOwn(supplements, lemma) ? supplements[lemma] : undefined
  const phraseGloss = key.includes(' ') ? chunkGloss.get(key) : undefined
  const meaning =
    data.corrections[id] ||
    selected?.[2] ||
    extra?.[0] ||
    phraseGloss ||
    base?.[0] ||
    raw?.[0] ||
    chunkGloss.get(key) ||
    ''
  const english = selected?.[3] || extra?.[1] || base?.[2] || raw?.[2] || ''
  const [rank, , tags] = index[lemma] || [0, '', '']
  const known = card
    ? retention(card)
    : rank
      ? clamp(0.98 - rank / (data.profile.lexical * 1.8), 0.02, 0.88)
      : 0.32
  return {
    id,
    word,
    lemma,
    meaning,
    phonetic: raw?.[1] || base?.[1] || '',
    english,
    rank,
    tags,
    forms: base?.[5] || '',
    hint: english.split('\n')[0] || '结合前后的动作和描述，猜猜这个表达是什么意思。',
    sense,
    kind: lemma.includes(' ') ? '短语' : '单词',
    known,
    evidence: card?.reviews || 0,
    saved: !!card?.saved,
    collocations: extra?.[3],
    example: extra?.[2],
    roots: extra?.[4],
    note: card?.note,
    pinned: card?.pinned,
    origin: data.corrections[id]
      ? '个人纠正'
      : selected
        ? '语境规则'
        : extra
          ? '双解补充'
          : phraseGloss
            ? '织读短语'
            : 'ECDICT',
  }
}
let vocabulary: [string, number][] | undefined
function closeTo(word: string, target: string) {
  if (Math.abs(word.length - target.length) > 1) return false
  let left = 0,
    end = 0
  while (left < word.length && word[left] === target[left]) left++
  while (end < Math.min(word.length, target.length) - left && word.at(-1 - end) === target.at(-1 - end)) end++
  const first = word.slice(left, word.length - end),
    second = target.slice(left, target.length - end)
  return (
    first.length + second.length <= 2 ||
    (first.length === 2 && second.length === 2 && first[0] === second[1] && first[1] === second[0])
  )
}
export async function suggest(query: string, limit = 7) {
  const term = normalize(query).slice(0, 48)
  if (!term) return []
  if (/[\u3400-\u9fff]/.test(term))
    return chunks
      .filter(([source, english]) => source.includes(term) && !clauseStart.test(english))
      .sort((first, second) => first[0].length - second[0].length)
      .slice(0, limit)
      .map(([source, english]) => ({ word: english, meaning: source, close: false }))
  const index = await loadIndex()
  vocabulary ??= Object.entries(index)
    .filter(([, entry]) => entry[0])
    .map(([word, entry]) => [word, entry[0]] as [string, number])
    .sort((first, second) => first[1] - second[1])
  const words: string[] = index[term] ? [term] : []
  for (const phrase of idioms)
    if (words.length < 3 && phrase.startsWith(term) && phrase !== term) words.push(phrase)
  // Base forms come first, so "commu" offers community before communities.
  const inflected: string[] = []
  for (const [word] of vocabulary) {
    if (words.length >= limit) break
    if (word === term || !word.startsWith(term)) continue
    if (index[word][1]?.startsWith(term)) inflected.push(word)
    else words.push(word)
  }
  words.push(...inflected.slice(0, limit - words.length))
  const close = !words.length && term.length > 3
  if (close)
    for (const [word] of vocabulary) {
      if (words.length >= 4) break
      if (closeTo(term, word)) words.push(word)
    }
  return Promise.all(
    words.map(async (word) => {
      const entry = await row(word)
      const base = entry?.[0] ? entry : entry?.[6] ? await row(entry[6]) : undefined
      return { word, meaning: (base?.[0] || chunkGloss.get(word) || '').split('\n')[0], close }
    }),
  )
}
const targetTags: Record<string, string> = {
  中高考: 'gk',
  四级: 'cet4',
  六级: 'cet6',
  考研: 'ky',
  雅思: 'ielts',
  托福: 'toefl',
}
export function selectMarks(text: string, data: Data, index: Index, now = Date.now()): Mark[] {
  const profile = data.profile
  const tokens = Array.from(text.matchAll(wordPattern))
  const interests = [...profile.goals, ...profile.interests]
  const topic = domainOf(text)
  const affinity = topicAffinity(data, topic)
  const scored: (Mark & { score: number })[] = []
  const seen = new Set<string>()
  let phraseEnd = 0
  for (let cursor = 0; cursor < tokens.length; cursor++) {
    const token = tokens[cursor]
    const start = token.index!
    let end = start + token[0].length
    let key = normalize(token[0])
    if (!safeKey(key)) continue
    let phrase = false
    const width = Math.max(phraseWidths.get(key) || 0, phraseWidths.get(lemmaOf(key, index)) || 0)
    for (let count = Math.min(width, tokens.length - cursor); count >= 2; count--) {
      const last = tokens[cursor + count - 1]
      const stop = last.index! + last[0].length
      const trial = normalize(text.slice(start, stop))
      if (fixedPhrases.has(trial) || idioms.has(lemmaOf(trial, index))) {
        key = trial
        end = stop
        phrase = true
        break
      }
    }
    const lemma = lemmaOf(key, index)
    const id = cardId(lemma, senseOf(lemma, text)?.[1])
    const card = data.cards[id] || data.cards[cardId(lemma)]
    const due = card?.saved && card.due <= now && profile.autoReview
    if (end <= phraseEnd && !due && card?.pinned !== 'learn') continue
    if (phrase) phraseEnd = Math.max(phraseEnd, end)
    if (
      seen.has(id) ||
      card?.pinned === 'known' ||
      (!card && !phrase && (key.length < 3 || ignored.has(key) || /^[A-Z]{2,}$/.test(token[0])))
    )
      continue
    seen.add(id)
    const [position, , tags] = index[lemma] || index[key] || [0, '', '']
    const rank = phrase ? 2000 : position || (tags || card ? 5000 : 0)
    if (!rank && !card) continue
    const known = card ? retention(card, now) : 0
    if (!due && known > 0.81) continue
    const fit = Math.exp(-Math.abs(Math.log(Math.max(rank, 1) / (profile.lexical * 1.12))))
    const examAt = profile.goals.findIndex(
      (goal) => targetTags[goal] && tags.split(' ').includes(targetTags[goal]),
    )
    const exam = examAt >= 0
    const relevant =
      interests.includes(topic) ||
      profile.interests.some((term) => term && text.toLowerCase().includes(term.toLowerCase()))
    const priority = profile.goals.indexOf(topic)
    const vocabularyInContext = card?.examples.some((example) => domainOf(example.text) === topic)
    const phraseBonus = phrase ? (idioms.has(lemma) ? 0.09 : 0.05) : 0
    const value =
      fit * 0.72 +
      (due ? 0.8 : 0) +
      (exam ? 0.16 / (1 + examAt * 0.28) : 0) +
      phraseBonus +
      (relevant ? 0.09 / (1 + Math.max(0, priority) * 0.25) : 0) +
      affinity * 0.07 +
      (due && !vocabularyInContext ? 0.08 : 0) +
      (card?.pinned === 'learn' ? 0.65 : 0) +
      Math.min(0.16, (card?.lookups || 0) * 0.055) -
      known * 0.25 +
      Math.min(0.08, 110 / Math.max(1000, rank))
    if (value < 0.24 && !card) continue
    scored.push({
      start,
      end,
      id,
      score: value,
      power: clamp((1 - known) * (0.5 + profile.aid * 0.5), 0.12, 1),
      why: due
        ? '到期复现'
        : exam
          ? '学习目标'
          : phrase
            ? '常用搭配'
            : card?.lookups
              ? '曾经查过'
              : '接近你的词频范围',
    })
  }
  // In a text that is all English, a mark every other line is enough. More would only get in the way.
  const density = /[\u3400-\u9fff]/.test(text) ? 1 : 0.5
  const limit = Math.min(10, Math.ceil(tokens.length * (0.028 + profile.aid * 0.043) * density))
  const chosen: Mark[] = []
  for (const mark of scored.sort((first, second) => second.score - first.score)) {
    if (chosen.length >= limit) break
    if (!chosen.some((other) => mark.start < other.end && mark.end > other.start)) chosen.push(mark)
  }
  return chosen.sort((first, second) => first.start - second.start)
}
function matchCase(original: string, term: string) {
  if (original === original.toUpperCase()) return term.toUpperCase()
  return /^[A-Z]/.test(original) ? term[0].toUpperCase() + term.slice(1) : term
}
const names = /^(?:[A-Z][a-z]+|I|Mon|Tues|Wednes|Thurs|Fri|Satur|Sun)(?:day)?$/
/** Whether this word is probably above the reader, going by frequency and by what they have shown they know. */
function above(word: string, data: Data, index: Index) {
  const key = normalize(word)
  if (key.length < 3 || ignored.has(key)) return false
  const lemma = lemmaOf(key, index)
  const card = data.cards[cardId(lemma)]
  if (card) return card.pinned !== 'known' && retention(card) < 0.7
  const rank = index[lemma]?.[0] || index[key]?.[0]
  if (rank) return rank > data.profile.lexical * 1.25
  return !key.split(/['-]/).every((part) => index[part]?.[0] && index[part][0] <= data.profile.lexical * 1.25)
}
/** Two new words in a hundred. The fraction is settled by the text itself, so a reload shows the same page. */
export function freshLimit(source: string, share: number) {
  const amount = (hanCount(source) / 1.6) * 0.02 + (share > 0.45 ? 0.5 : 0.25)
  return Math.floor(amount + (Number.parseInt(hash(source), 36) % 100) / 100)
}
/** Whole phrases rarely add up to the exact share, and dense pages offer few, so study mode aims a little higher. */
const reachShare = (share: number) => Math.min(1, share + Math.max(0, share - 0.2))
/** Leaves out terms the page already explains in English. */
function unexplained(text: string, units: Unit[]) {
  if (!/[a-z]/i.test(text)) return units
  const existing = ` ${normalize(text).replace(/[^a-zé'-]+/g, ' ')} `
  return units.filter(
    (unit) =>
      !existing.includes(` ${normalize(unit.english)} `) &&
      !/^\s*[（(]\s*(?:(?:英文|英语|简称|缩写)\s*[：:]?\s*)?[a-z]/i.test(text.slice(unit.end)) &&
      !(/[a-z]\s*[（(]\s*$/i.test(text.slice(0, unit.start)) && /^\s*[）)]/.test(text.slice(unit.end))),
  )
}
/** What stands directly before and after a text that is only part of a sentence. */
export type Around = [before: string, after: string]
const alone: Around = ['', '']
export function selectUnits(
  text: string,
  data: Data,
  sentences: Unit[] = [],
  around = alone,
  { wanted, avoid = [] }: { wanted?: number; avoid?: { start: number; end: number }[] } = {},
) {
  const { profile } = data
  const share = wanted ?? shareOf(profile)
  const total = Math.max(1, hanCount(text))
  if (sentences.length && profile.rewriteUnit === 'sentences') return sentences
  const spent = sentences.reduce((sum, unit) => sum + hanCount(text.slice(unit.start, unit.end)), 0)
  if (sentences.length && spent / total >= reachShare(share) * 0.85) return sentences
  const due = profile.autoReview
    ? dueCards(data)
        .slice(0, 60)
        .map((card) => normalize(card.word))
    : []
  const review = due.length
    ? (unit: Unit) => {
        const english = ` ${normalize(unit.english)} `
        return due.some((word) => english.includes(` ${word} `) || english.includes(` ${word}s `))
      }
    : undefined
  const learned = (unit: Unit) => data.cards[cardId(unit.english)]?.pinned !== 'known' || share > 0.3
  const index = known as Index | undefined
  const units = unexplained(text, unitsWithin(text, around)).filter(
    (unit) =>
      learned(unit) &&
      [...sentences, ...avoid].every((other) => unit.end <= other.start || unit.start >= other.end),
  )
  const chosen = chooseUnits(text, units, {
    share: reachShare(share) - spent / total,
    fresh: index ? (word) => above(word, data, index) : undefined,
    freshLimit: freshLimit(text, share),
    review,
  })
  return [...sentences, ...chosen].sort((first, second) => first.start - second.start)
}
function unitsWithin(text: string, [before, after]: Around) {
  if (!before && !after) return findUnits(text, phrases)
  const end = before.length + text.length
  return findUnits(before + text + after, phrases)
    .filter((unit) => unit.start >= before.length && unit.end <= end)
    .map((unit) => ({ ...unit, start: unit.start - before.length, end: unit.end - before.length }))
}
const starters = new Set(
  'the a an this that these those it he she we they you there here in on at for with from by to of as and but or so if when while after before since because although though however then now today yesterday tomorrow after all some many most more every each no not what why how who where which his her my your our their its one two three four five six seven eight nine ten can could will would should may might must do does did is are was were have has had let get make take go please just only even also both either such because during until unless without within about over under through between among against last next first second finally recently usually often sometimes'.split(
    ' ',
  ),
)
function fitCase(english: string, atStart: boolean, index?: Index) {
  if (atStart) return english
  const first = english.match(/^[A-Z][a-z'’]*/)?.[0]
  if (!first || first === 'I' || first.startsWith("I'")) return english
  const lower = first.toLowerCase()
  const rest = english.slice(first.length)
  // Another capital right behind it makes it a name: South Korea, Yu Chengdong.
  const named = properNames.has(first) || /^ [A-Z][a-z]/.test(rest)
  const common =
    starters.has(lower) || (!named && !!(index?.[lower] || index?.[lower.replace(/(?:es|s|ed|d)$/, '')]))
  return common ? lower + english.slice(first.length) : english
}
/** Picks whole clauses worth saying in English and has them translated on this device. */
export async function sentenceUnits(
  text: string,
  data: Data,
  translate: (text: string) => Promise<string>,
  [before, after] = alone,
): Promise<Unit[]> {
  const index = await loadIndex()
  const share = shareOf(data.profile)
  const total = hanCount(text)
  if (total < 6) return []
  const parts = clauses(text).filter((part) => {
    const source = text.slice(part.start, part.end),
      size = hanCount(source)
    return (
      size >= 5 &&
      size <= 34 &&
      size / source.length > 0.6 &&
      !/[《》“”"「」『』【】（）()…—、/|]/.test(source) &&
      // Half a sentence that continues in a link would be translated without its other half.
      !(part.start === 0 && /[\p{L}\p{N}]$/u.test(before)) &&
      !(part.end === text.length && /^[\p{L}\p{N}]/u.test(after)) &&
      !sensitive(source)
    )
  })
  const seed = (part: { start: number; end: number }) =>
    (Number.parseInt(hash(text.slice(part.start, part.end)), 36) % 1000) / 1000
  // One clause that is the whole text can only be all or nothing, so a share becomes a chance.
  if (parts.length === 1 && hanCount(text.slice(parts[0].start, parts[0].end)) > total * 0.75) {
    if (seed(parts[0]) > share * 1.1 || (total < 9 && !/[。！？!?]$/.test(text))) return []
  }
  const budget = total * reachShare(share)
  const limit = Math.max(1, freshLimit(text, share))
  const chosen: Unit[] = []
  let used = 0,
    news = 0,
    tries = 0
  const eager = data.profile.rewriteUnit === 'sentences'
  const reach = share > 0.5 ? 40 : eager ? 16 : share > 0.25 ? 9 : 5
  for (const part of parts.sort(
    (first, second) => Number(second.whole) - Number(first.whole) || seed(first) - seed(second),
  )) {
    if (used >= budget * (eager ? 0.95 : 0.8) || tries >= reach) break
    const source = text.slice(part.start, part.end),
      size = hanCount(source)
    if (
      chosen.length ? used + size > budget * 1.3 : size > Math.max(budget * 1.7, parts.length === 1 ? 99 : 12)
    )
      continue
    tries++
    const english = (
      await translate(
        part.whole && /[。！？!?]/.test(text[part.end] || '') ? source + text[part.end] : source,
      )
    ).replace(/[.。!?]\s*$/, '')
    if (!english) continue
    const atStart = /(?:^|[。！？!?\n]\s*)$/.test(before + text.slice(0, part.start))
    const words = Array.from(english.matchAll(wordPattern), (match) => match)
    const hard = words.filter(
      (match) => !(match.index > 0 && names.test(match[0])) && above(match[0], data, index),
    ).length
    if (hard > Math.max(limit - news, Math.floor(words.length * (share > 0.5 ? 0.12 : 0.06)))) continue
    chosen.push({ start: part.start, end: part.end, english: fitCase(english, atStart, index), weight: 9 })
    used += size
    news += hard
  }
  return chosen.sort((first, second) => first.start - second.start)
}
/** Where each English stretch ended up, and the Chinese it stands for. */
function piecesOf(source: string, text: string, units: Unit[]) {
  const pieces: Piece[] = []
  const lower = text.toLowerCase()
  let cursor = 0
  for (const unit of units) {
    const start = lower.indexOf(unit.english.toLowerCase(), cursor)
    if (start < 0) continue
    cursor = start + unit.english.length
    pieces.push({ start, end: cursor, source: source.slice(unit.start, unit.end) })
  }
  return pieces
}
export function offlineRewrite(text: string, data: Data) {
  const profile = data.profile
  if (/[\u3400-\u9fff]/.test(text)) return applyUnits(text, selectUnits(text, data))
  if (sensitive(text) || !profile.simplifyEnglish) return text
  let output = text
  if (profile.syntax < 0.6) {
    output = output.replace(simpleExpression, (match) => {
      const source = match.toLowerCase()
      if (source === 'postponed' && data.cards[cardId('postpone')]?.saved) return match
      const simple = simplifications.get(source)
      return simple ? matchCase(match, simple) : match
    })
  }
  if (profile.lexical > 3300 || (profile.autoReview && data.cards[cardId('postpone')]?.due <= Date.now())) {
    output = output
      .replace(
        /\b(will|may|can|could|should|must|might|to) put off(?= (?:the |a |our |their )?(?:meeting|event|trip|match|decision|conference|flight)\b)/gi,
        '$1 postpone',
      )
      .replace(
        /\b((?:meeting|event|trip|match|decision|conference|flight) (?:was|were|has been|had been|is)) put off\b(?![-/])/gi,
        '$1 postponed',
      )
  }
  return output
}
export function validChange(source: string, output: string) {
  if (
    !output.trim() ||
    output.length > source.length * 5 + 24 ||
    output.length < source.length * 0.34 ||
    sensitive(output) ||
    /[<>]|https?:|```/.test(output)
  )
    return false
  const constants = (text: string): string[] => text.match(/\d+(?:[.,:/-]\d+)*|\b[A-Z]{2,}\b/g) || []
  if (/[\u3400-\u9fff]/.test(source)) {
    // Order and Chinese numerals may change with the sentence, the figures themselves may not.
    const before = constants(source),
      after = constants(output)
    return (
      before.every((item) => after.includes(item)) &&
      (/[零一二两三四五六七八九十百千万亿半]/.test(source) || after.every((item) => before.includes(item))) &&
      findNegation(source) === findNegation(output)
    )
  }
  if (constants(source).join('|') !== constants(output).join('|')) return false
  const negatives = (text: string) =>
    text.match(
      /\b(?:no|never|not|without|cannot|neither|none|nobody|nothing)\b|n['’]t\b|没有|没(?:能|有|法)|无法|未(?:能|曾|必|经|见|在|被|获|付|完成)|不(?!仅|但|过|同|错|少)|禁止|拒绝|并非/gi,
    )?.length || 0
  if (negatives(source) !== negatives(output)) return false
  if (!/[\u3400-\u9fff]/.test(source)) {
    const names = source.match(/(?<!^)(?<![.!?] )\b[A-Z][a-z]+\b/g) || []
    if (names.some((name) => !output.includes(name)) || /[\u3400-\u9fff]/.test(output)) return false
  }
  return true
}
export function correctionKey(source: string, site = '') {
  return site ? `site:${site}\n${source}` : 's:' + source
}
export interface LineOptions {
  /** A finished rewrite from an AI service. */
  remote?: { text: string; reason: string }
  /** Clauses already translated on this device. */
  sentences?: Unit[]
  notice?: string
  site?: string
  originalOnly?: boolean
  /** A button, a menu entry or a table heading. */
  label?: boolean
  around?: Around
}
export async function makeLine(source: string, data: Data, options: LineOptions = {}): Promise<Line> {
  const {
    remote,
    sentences = [],
    notice = '',
    site = '',
    originalOnly = false,
    label = false,
    around,
  } = options
  const index: Index = await loadIndex()
  const personal = data.corrections[correctionKey(source, site)]
  const chinese = /[\u3400-\u9fff]/.test(source)
  let text = source,
    reason = '保留原文',
    pieces: Piece[] | undefined
  if (originalOnly) reason = '原文高亮'
  else if (personal !== undefined) {
    text = personal || source
    reason = '个人纠正'
  } else if (remote && validChange(source, remote.text)) {
    text = remote.text
    reason = remote.reason || '按你的阅读水平改写'
  } else if (label && chinese) {
    const english = interfaceText(source, phrases)
    const simple = (word: string) =>
      !index[normalize(word)]?.[0] || index[normalize(word)][0] <= data.profile.lexical * 2.5
    if (english && (wordsIn(english) as string[]).every(simple)) {
      text = english
      reason = '界面文字'
      pieces = [{ start: 0, end: text.length, source }]
    }
  } else if (chinese) {
    const units = selectUnits(source, data, sentences, around)
    text = applyUnits(source, units, around?.[0])
    pieces = piecesOf(source, text, units)
    if (units.length) reason = sentences.length ? '本机翻译引擎 · 整句' : '本机词组改写'
  } else {
    text = offlineRewrite(source, data)
    if (text !== source) reason = '离线同义改写 · 调整表达难度'
  }
  // Matrix or Mate in a Chinese sentence is somebody's product, not a word to learn.
  const brand = (mark: Mark) =>
    chinese &&
    /[A-Z]/.test(text[mark.start]) &&
    !pieces?.some((piece) => piece.start <= mark.start && piece.end >= mark.end)
  const marks =
    label && text !== source ? [] : selectMarks(text, data, index).filter((mark) => remote || !brand(mark))
  if (originalOnly && chinese) {
    for (const { start, end, english } of selectUnits(text, data)) {
      const id = cardId(english)
      if (data.cards[id]?.pinned === 'known' || marks.some((mark) => mark.start < end && mark.end > start))
        continue
      marks.push({ start, end, id, term: english, power: 0.85, why: text.slice(start, end) })
    }
    marks.sort((first, second) => first.start - second.start)
  }
  return { source, text, marks, reason, pieces, protected: false, notice }
}
/** Button and menu text is only worth reading in English when the words are easy. */
/** Menu entries have usual names, which the word list knows better than a translator that sees two characters. */
export const labelName = (text: string) =>
  // The Chinese that goes with a risky button is added later, when the button is put together.
  interfaceText(text.trim(), phrases)?.replace(/(?<=[a-z]) [\u3400-\u9fff]+$/i, '')
const easyLabel = (english: string, data: Data, index: Index) =>
  (wordsIn(english) as string[]).every((word) => {
    const rank = index[normalize(word)]?.[0]
    return !rank || rank <= data.profile.lexical * 2.5
  })
/**
 * Puts a translated passage together for this reader: all of it in English, or Chinese in which whole easy
 * sentences and, where those do not fill the share, single phrases are English.
 */
export async function weaveParts(
  parts: { english: string; chinese: string; gap?: string }[],
  data: Data,
  shape: Shape,
  label = false,
): Promise<Woven> {
  const index = await loadIndex()
  const { profile } = data
  const share = shareOf(profile)
  const sides = parts.map(({ english, chinese }) => ({ english: untag(english), chinese: untag(chinese) }))
  const clean = (text: string) => text.replace(/<[^<>]*>/g, '')
  const inEnglish = new Set<number>()
  if (shape !== 'mixed') parts.forEach((_, part) => inEnglish.add(part))
  else if (label) {
    if (!sides[0].chinese.text || easyLabel(sides[0].english.text, data, index)) inEnglish.add(0)
  } else {
    const list = sides
      .map(({ english, chinese }, part) => ({
        part,
        size: hanCount(chinese.text) || 1,
        seed: (Number.parseInt(hash(chinese.text || english.text), 36) % 1000) / 1000,
        words: wordsIn(english.text) as string[],
        bare: !chinese.text,
      }))
      .sort((first, second) => first.seed - second.seed)
    const budget = list.reduce((sum, item) => sum + item.size, 0) * reachShare(share)
    let used = 0
    for (const { part, size, seed, words, bare } of list) {
      const hard = words.filter((word) => !names.test(word) && above(word, data, index)).length
      const fits =
        list.length === 1
          ? seed <= share * 1.1
          : used < budget * 0.8 && (used ? used + size <= budget * 1.3 : size <= Math.max(budget * 1.7, 12))
      if (!bare && (!fits || hard > Math.max(1, words.length * 0.12))) continue
      inEnglish.add(part)
      used += size
    }
  }
  const total = sides.reduce((sum, { chinese }) => sum + hanCount(chinese.text), 0) || 1
  const said = sides.reduce(
    (sum, { chinese }, part) => sum + (inEnglish.has(part) ? hanCount(chinese.text) : 0),
    0,
  )
  const left = Math.max(0, (share * total - said) / Math.max(1, total - said))
  const links: Woven['links'] = []
  const ends: Woven['parts'] = []
  let text = ''
  const add = (piece: string) => {
    if (/[\p{L}\p{N}%),;:]$/u.test(text) && /^[\p{L}\p{N}(]/u.test(piece)) {
      const [one, two] = [text.at(-1)!, piece[0]]
      // English needs a space against either language, two Chinese characters never do.
      if (/[^\u3400-\u9fff]/.test(one) || /[^\u3400-\u9fff]/.test(two)) text += ' '
    }
    const start = text.length
    text += piece
    return start
  }
  for (const [part, side] of sides.entries()) {
    const english = inEnglish.has(part)
    const { text: body, links: marked } = english ? side.english : side.chinese
    const units =
      english || label || left < 0.03
        ? []
        : selectUnits(body, data, [], alone, { wanted: left, avoid: marked })
    const say = (from: number, to: number) => {
      const piece = body.slice(from, to)
      // A sentence that could not be translated safely stays entirely in Chinese.
      if (english) return /[\u3400-\u9fff]/.test(piece) ? piece : offlineRewrite(piece, data)
      const mine = units.filter((unit) => unit.start >= from && unit.end <= to)
      if (!mine.length) return piece
      const said = applyUnits(
        piece,
        mine.map((unit) => ({ ...unit, start: unit.start - from, end: unit.end - from })),
        body.slice(0, from),
      )
      // The sentence goes on in Chinese after the link, so it keeps Chinese punctuation.
      return /[，；：、。！？]$/.test(piece) ? said.replace(/[^\p{L}\p{N}]\s*$/u, piece.at(-1)!) : said
    }
    if (text)
      text += parts[part - 1].gap || (/[\u3400-\u9fff。！？，；：」』）]$/.test(text) && !english ? '' : ' ')
    let cursor = 0
    for (const link of marked) {
      if (link.start > cursor) add(say(cursor, link.start))
      const start = add(body.slice(link.start, link.end))
      links.push({ part, id: link.id, start, end: text.length })
      cursor = link.end
    }
    if (cursor < body.length) add(say(cursor, body.length))
    ends.push({ end: text.length, english: clean(side.english.text), chinese: clean(side.chinese.text) })
  }
  if (label) {
    const { english, chinese } = ends[0]
    // A button that pays or deletes says so in Chinese as well.
    const both = inEnglish.has(0) && weighty.test(chinese)
    if (inEnglish.has(0) && /^[a-z]/.test(text)) text = text[0].toUpperCase() + text.slice(1)
    if (both) text += ' ' + chinese
    return {
      text,
      links,
      marks: [],
      parts: [{ end: text.length, english, chinese }],
      short: chinese || undefined,
    }
  }
  const marks = selectMarks(text, data, index).filter(
    (mark) =>
      links.every((link) => mark.end <= link.start || mark.start >= link.end) &&
      ends.every(({ end }) => mark.end <= end || mark.start >= end),
  )
  return { text, links, marks, parts: ends }
}
export function grammarHints(text: string) {
  const rules: [RegExp, string, string][] = [
    [
      /\b(?:have|has|had) (?:\w+ed|been|done|gone|seen|taken|made|written)\b/i,
      '完成时',
      '把事件与现在或过去的某个参照时间联系起来。',
    ],
    [
      /\b(?:is|are|was|were|been|be) (?:\w+ed|made|given|taken|seen|built|held|known|written)\b/i,
      '被动语态',
      '主语是动作的承受者，留意 be 后面的过去分词。',
    ],
    [/\b(?:am|is|are|was|were) \w+ing\b/i, '进行时', '描述某个时刻正在发生的动作。'],
    [/\b(?:because of|owing to|due to)\b/i, '原因短语', '后接名词或名词短语，说明前面事件的原因。'],
    [/\b(?:although|though|even though)\b/i, '让步从句', '先找到“虽然……”的部分，再定位主要结论。'],
    [/\b(?:if|unless)\b/i, '条件结构', '区分前提和这个条件下可能出现的结果。'],
    [/\b(?:which|whose|who)\b/i, '关系词或疑问词', '检查是否在补充说明前面的名词。'],
    [/\b(?:in order to|so that)\b/i, '目的结构', '留意动作想达到的目标。'],
    [/\b(?:however|in contrast|but)\b/i, '转折', '重点留意转折后作者强调的信息。'],
    [/\b(?:could you|would you mind)\b/i, '礼貌请求', '用委婉的语气降低请求的强度。'],
  ]
  return rules.flatMap(([pattern, type, tip]) => {
    const match = text.match(pattern)
    return match ? [{ term: match[0], type, tip }] : []
  })
}
export function planKey(profile: Profile) {
  return [
    profile.level,
    profile.lexical,
    shareOf(profile).toFixed(2),
    profile.simplifyEnglish,
    profile.syntax.toFixed(2),
    profile.span.toFixed(2),
    profile.goals.join(','),
    profile.foreignPages,
    profile.rewriteUnit,
    profile.mode === 'full' ? profile.fullChinese : '',
  ].join('/')
}
