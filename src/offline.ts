import {
  cardId,
  clamp,
  domainOf,
  hash,
  normalize,
  retention,
  safeKey,
  shouldProtect,
  sensitive,
  topicAffinity,
  type Data,
  type Entry,
  type Line,
  type Mark,
  type Profile,
} from './model.ts'
import { extraChunks } from './phrases.ts'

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
自由|freedom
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
const chunkStarts = new Map<string, string[][]>()
const chunkGloss = new Map<string, string>()
for (const chunk of chunks) {
  const [source, english] = chunk
  if (!chunkStarts.has(source[0])) chunkStarts.set(source[0], [])
  chunkStarts.get(source[0])!.push(chunk)
  if (!chunkGloss.has(normalize(english))) chunkGloss.set(normalize(english), source)
}

const pairs: [string, string][] = [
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
]
const idioms = new Set(
  'as a result|in order to|in fact|at the same time|on the other hand|be interested in|because of|in spite of|call off|put off|carry out|take part in|take care of|pay attention to|make a difference|look forward to|deal with|give up|look up|turn out|depend on|find out|take off|run out of|go through|figure out|focus on|work out|break down|set up|come up with|make use of|as well as|as soon as|so that|rather than|in addition to|according to|instead of|even though|for example|sustainable development|climate change|artificial intelligence|machine learning|social media|free refills|stay up late|in the long run|economic growth|at least|no longer|keep in mind'.split(
    '|',
  ),
)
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
const buckets = new Map<string, Promise<Record<string, Row>>>()
const dictionary = (part: string) =>
  fetch(chrome.runtime.getURL(`dictionary/${part}.json`)).then((response) => response.json())
const loadIndex = () =>
  (ranked ??= dictionary('index').then((entries) => Object.setPrototypeOf(entries, null) as Index))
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
  if (key === 'was' || key === 'were') return 'be'
  const first = key.split(' ')[0]
  const base = index[first]?.[1] || first
  const term = base + key.slice(first.length)
  return first === key || idioms.has(term) ? term : key
}
function senseOf(key: string, text: string) {
  return Object.hasOwn(senses, key) ? senses[key].find((option) => option[0].test(text)) : undefined
}
export async function lookup(word: string, text: string, data: Data): Promise<Entry> {
  const index = await loadIndex()
  const key = normalize(word).slice(0, 125)
  const raw = await row(key)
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
  const tokens = Array.from(text.matchAll(/[a-zA-Z]+(?:['’-][a-zA-Z]+)*/g))
  const interests = [...profile.goals, ...profile.interests]
  const topic = domainOf(text)
  const affinity = topicAffinity(data, topic)
  const scored: (Mark & { score: number })[] = []
  const seen = new Set<string>()
  for (let cursor = 0; cursor < tokens.length; cursor++) {
    const token = tokens[cursor]
    const start = token.index!
    let end = start + token[0].length
    let key = normalize(token[0])
    if (!safeKey(key)) continue
    let phrase = false
    for (let count = Math.min(4, tokens.length - cursor); count >= 2; count--) {
      const last = tokens[cursor + count - 1]
      const stop = last.index! + last[0].length
      const trial = normalize(text.slice(start, stop))
      if (idioms.has(lemmaOf(trial, index)) || chunkGloss.has(trial)) {
        key = trial
        end = stop
        phrase = true
        break
      }
    }
    const lemma = lemmaOf(key, index)
    const id = cardId(lemma, senseOf(lemma, text)?.[1])
    const card = data.cards[id] || data.cards[cardId(lemma)]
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
    const due = card?.saved && card.due <= now && profile.autoReview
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
  const limit = Math.min(10, Math.ceil(tokens.length * (0.028 + profile.aid * 0.043)))
  const chosen: Mark[] = []
  const phrases = scored.filter((candidate) => candidate.id.includes(' '))
  for (const mark of scored.sort((first, second) => second.score - first.score)) {
    if (chosen.length >= limit) break
    if (
      !data.cards[mark.id] &&
      phrases.some((phrase) => phrase !== mark && phrase.start <= mark.start && phrase.end >= mark.end)
    )
      continue
    if (!chosen.some((other) => mark.start < other.end && mark.end > other.start)) chosen.push(mark)
  }
  return chosen.sort((first, second) => first.start - second.start)
}
function matchCase(original: string, term: string) {
  return /^[A-Z]/.test(original) ? term[0].toUpperCase() + term.slice(1) : term
}
const segmenter =
  typeof Intl.Segmenter === 'function' ? new Intl.Segmenter('zh-CN', { granularity: 'word' }) : undefined
function safeBoundary(text: string, start: number, stop: number, boundaries: Set<number>) {
  const source = text.slice(start, stop)
  if (segmenter && (!boundaries.has(start) || !boundaries.has(stop))) return false
  if (source === '太阳' && /^[能系穴镜光]/.test(text.slice(stop))) return false
  if (source === '咖啡' && /^[馆店杯机因豆色粉厅]/.test(text.slice(stop))) return false
  if (source === '学习英语' && /(想|在|要|去|该|爱|始|继续)$/.test(text.slice(0, start))) return false
  if (source.endsWith('人') && text[stop] === '民') return false
  return !/^(者|家|师|学院|专业|主义|产业|部门|公司|大学|委员会|部长|集团|银行|证券)/.test(text.slice(stop))
}
export function offlineRewrite(text: string, data: Data) {
  const profile = data.profile
  if (shouldProtect(text) || sensitive(text)) return text
  if (/[\u3400-\u9fff]/.test(text)) {
    const candidates: { start: number; end: number; english: string; score: number; clause: boolean }[] = []
    const boundaries = new Set<number>([0, text.length])
    if (segmenter) for (const part of segmenter.segment(text)) boundaries.add(part.index)
    const matched = new Set<string>()
    for (let start = 0; start < text.length; start++)
      for (const [source, english] of chunkStarts.get(text[start]) || []) {
        if (matched.has(source) || !text.startsWith(source, start)) continue
        const stop = start + source.length
        if (!safeBoundary(text, start, stop, boundaries)) continue
        const entire = /^[，,。！？!？；;\s]*$/.test(text.slice(0, start) + text.slice(stop))
        const clause = /^(?:I |The (?:match|meeting|weather)|This coffee|so I )/.test(english)
        if (clause) {
          if (
            !/(?:^|[。！？，,\s])$/.test(text.slice(0, start)) ||
            !/^(?:[。！？，,\s]|$)/.test(text.slice(stop))
          )
            continue
          if (profile.span < (entire && english.length > 34 ? 0.68 : 0.44)) continue
        }
        if (source === '研究表明' && text.slice(stop).startsWith('，')) continue
        if (/[一二三四五六七八九十每几两\d]/.test(text[start - 1] || '') && !/(杯|个)/.test(source[0]))
          continue
        const card =
          data.cards[cardId(english)] ||
          (/postponed/.test(english) ? data.cards[cardId('postpone')] : undefined)
        const review = profile.autoReview && card?.saved && card.pinned !== 'known' && card.due <= Date.now()
        matched.add(source)
        candidates.push({
          start,
          end: stop,
          english,
          clause,
          score:
            source.length +
            Number.parseInt(hash(source + text).slice(-2), 36) / 2000 +
            (review ? 10 : 0) +
            (start === 0 && clause ? 2 : 0),
        })
      }
    const selected: typeof candidates = []
    const budget = Math.ceil(text.replace(/[^\u3400-\u9fff]/g, '').length * profile.languageShare)
    let used = 0
    for (const item of candidates.sort((first, second) => second.score - first.score)) {
      if (used >= budget || selected.length >= 7) break
      if (selected.some((other) => item.start <= other.end && item.end >= other.start)) continue
      if (
        candidates.some(
          (other) => !other.clause && other.start <= item.start && other.end >= item.end && other !== item,
        )
      )
        continue
      if (used && used + item.end - item.start > budget + 1) continue
      selected.push(item)
      used += item.end - item.start
    }
    let output = text
    for (const item of selected.sort((first, second) => second.start - first.start))
      output = output.slice(0, item.start) + ' ' + item.english + ' ' + output.slice(item.end)
    if (!selected.length) return text
    output = output
      .replace(/ +([。！？；：，、,.!?])/g, '$1')
      .replace(/([，。！？；、]) +/g, '$1')
      .trim()
    output = output.replace(/(^|[。？！])([A-Z][A-Za-z ,'-]+)。(?!$)/g, '$1$2. ')
    if (!/[\u3400-\u9fff]/.test(output))
      output = output.replace(/。/g, '.').replace(/，/g, ', ').replace(/！/g, '!').replace(/？/g, '?')
    return output
  }
  let output = text
  if (profile.syntax < 0.6) {
    for (const [source, simple] of pairs) {
      if (source === 'postponed' && data.cards[cardId('postpone')]?.saved) continue
      output = output.replace(new RegExp(`\\b${source}\\b`, 'gi'), (match) => matchCase(match, simple))
    }
  }
  if (profile.lexical > 3300 || (profile.autoReview && data.cards[cardId('postpone')]?.due <= Date.now())) {
    output = output
      .replace(
        /\b(will|may|can|could|should|must|might|to) put off(?= (?:the |a |our |their )?(?:meeting|event|trip|match|decision|conference|flight)\b)/gi,
        '$1 postpone',
      )
      .replace(
        /\b((?:meeting|event|trip|match|decision|conference|flight) (?:was|were|has been|had been|is)) put off\b/gi,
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
  const constants = (text: string) => text.match(/\d+(?:[.,:/-]\d+)*|\b[A-Z]{2,}\b/g) || []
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
export async function makeLine(
  source: string,
  data: Data,
  protectedPage = false,
  remote?: { text: string; reason: string },
  notice = '',
  site = '',
): Promise<Line> {
  if (sensitive(source)) return { source, text: source, reason: '隐私保护', protected: true, marks: [] }
  const locked = protectedPage || shouldProtect(source)
  const personal = data.corrections[correctionKey(source, site)]
  const text = locked
    ? source
    : personal !== undefined
      ? personal || source
      : remote && validChange(source, remote.text)
        ? remote.text
        : offlineRewrite(source, data)
  const reason = locked
    ? '已保护原文'
    : personal !== undefined
      ? '个人纠正'
      : text === source
        ? '保留原文'
        : remote?.text === text
          ? remote.reason || '按你的阅读水平改写'
          : /[\u3400-\u9fff]/.test(source)
            ? '离线词组替换 · 保留中文上下文'
            : '离线同义改写 · 调整表达难度'
  const marks = await loadIndex().then((index) => selectMarks(text, data, index))
  return { source, text, marks, reason, protected: locked, notice }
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
    profile.languageShare.toFixed(2),
    profile.syntax.toFixed(2),
    profile.span.toFixed(2),
    profile.goals.join(','),
  ].join('/')
}
