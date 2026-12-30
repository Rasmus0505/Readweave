import {
  asMode,
  clamp,
  emptyDay,
  initial,
  kinds,
  levelDefaults,
  newCard,
  safeKey,
  sensitive,
  skillNames,
  studyFrom,
  type Card,
  type Data,
  type Lesson,
  type Skill,
} from './model.ts'
import { webDictionaries } from './dictionaries.ts'
import { foreignChoices } from './tongue.ts'

function cleanObject(input: unknown) {
  return JSON.parse(JSON.stringify(input), (key, value) => (key && !safeKey(key) ? undefined : value))
}
function number(value: unknown, low = 0, high = Number.MAX_SAFE_INTEGER) {
  return typeof value === 'number' && Number.isFinite(value) ? clamp(value, low, high) : low
}
function asString(value: unknown, limit = 500) {
  return typeof value === 'string' ? value.trim().slice(0, limit) : ''
}
function strings(value: unknown, limit = 100) {
  return Array.isArray(value)
    ? value
        .slice(0, limit)
        .map((term) => asString(term, 180))
        .filter(Boolean)
    : []
}
function pairs(value: unknown) {
  return Object.entries(value || {}).filter(([key]) => safeKey(key)) as [string, any][]
}
export function restore(input: unknown): Data {
  const raw = cleanObject(input)
  if (
    raw?.schema !== 1 ||
    !raw.profile ||
    !raw.cards ||
    typeof raw.cards !== 'object' ||
    Array.isArray(raw.cards) ||
    !raw.days ||
    !raw.articles
  )
    throw Error('文件不是织读 v1 备份，未更改现有数据')
  const data = initial(),
    profile = data.profile,
    source = raw.profile
  Object.assign(profile, levelDefaults(number(source.level, 0, 6)))
  for (const key of ['languageShare', 'syntax', 'span', 'aid'] as const)
    profile[key] = number(source[key], 0.02, 1)
  if (!source.mode) profile.languageShare = levelDefaults(profile.level).languageShare
  else profile.mode = asMode(source.mode)
  profile.studyShare = source.studyShare ? number(source.studyShare, 0.02, 1) : studyFrom(profile.languageShare)
  if (['auto', 'words', 'sentences'].includes(source.rewriteUnit)) profile.rewriteUnit = source.rewriteUnit
  else if (source.sentenceEngine === false) profile.rewriteUnit = 'words'
  if (['hover', 'below', 'blur'].includes(source.fullChinese)) profile.fullChinese = source.fullChinese
  profile.lexical = number(source.lexical, 100, 50000)
  for (const key of ['goals', 'interests', 'excluded', 'localOnly'] as const)
    profile[key] = strings(source[key], 500)
  profile.aim = asString(source.aim)
  for (const key of [
    'initialized',
    'interfaceText',
    'originalOnly',
    'hoverHints',
    'privateMode',
    'checks',
    'rewards',
    'coachMemory',
    'autoReview',
    'autoCollect',
    'dailyDrill',
    'autoTune',
    'simplifyEnglish',
    'dockOn',
    'pairEnglish',
    'pairBlur',
    'selectTranslate',
    'writeHelp',
    'subtitles',
    'dictAuto',
  ] as const)
    if (typeof source[key] === 'boolean') profile[key] = source[key]
  if (!source.mode) profile.interfaceText = true
  if (['auto', 'light', 'dark'].includes(source.theme)) profile.theme = source.theme
  if (['marker', 'thread', 'dot'].includes(source.markStyle)) profile.markStyle = source.markStyle
  if (source.dock === 'left') profile.dock = 'left'
  if (['tint', 'line', 'off'].includes(source.changeStyle)) profile.changeStyle = source.changeStyle
  if (!source.look) {
    if (profile.markStyle === 'marker') profile.markStyle = 'thread'
    if (profile.changeStyle === 'tint') profile.changeStyle = 'line'
  }
  if (foreignChoices.includes(source.foreignPages)) profile.foreignPages = source.foreignPages
  if (Array.isArray(source.dicts)) {
    const dicts = [...new Set(strings(source.dicts, 40))].filter((id) =>
      /^(?:zh|en|own-[\da-f]{8})$/.test(id),
    )
    if (dicts.length) profile.dicts = dicts
  }
  if (Array.isArray(source.webDicts))
    profile.webDicts = strings(source.webDicts, 40).filter((id) => Object.hasOwn(webDictionaries, id))
  if (source.recallGoal) profile.recallGoal = number(source.recallGoal, 0.8, 0.97)
  if (source.reader) {
    profile.reader.size = number(source.reader.size, 16, 30)
    profile.reader.leading = number(source.reader.leading, 1.5, 2.4)
    profile.reader.width = number(source.reader.width, 520, 900)
    if (source.reader.face === 'sans') profile.reader.face = 'sans'
    if (['paper', 'night'].includes(source.reader.tone)) profile.reader.tone = source.reader.tone
  }
  const voice = source.voice || {}
  for (const key of ['accent', 'voice'] as const)
    if (typeof voice[key] === 'string') profile.voice[key] = asString(voice[key])
  for (const key of ['lookup', 'hover', 'adaptive', 'shadow', 'autoRead'] as const)
    if (typeof voice[key] === 'boolean') profile.voice[key] = voice[key]
  profile.voice.rate = number(voice.rate, 0.5, 1.6)
  profile.voice.repeat = number(voice.repeat, 1, 5)
  profile.voice.pause = number(voice.pause, 0, 8)
  for (const [key, entry] of pairs(raw.cards)) {
    if (
      !key.startsWith('w:') ||
      typeof entry?.word !== 'string' ||
      !entry.word.trim() ||
      !entry.skills ||
      !entry.id ||
      entry.id !== key
    )
      throw Error('备份中包含无效的学习卡片')
    const card = newCard(
      {
        word: entry.word,
        sense: asString(entry.sense, 50),
        kind: kinds.includes(entry.kind) ? entry.kind : '单词',
        meaning: asString(entry.meaning, 520),
        phonetic: asString(entry.phonetic),
        tags: asString(entry.tag),
      },
      { text: asString(entry.text), original: asString(entry.original), site: asString(entry.site) },
    )
    if (card.id !== key) throw Error('备份词条标识不匹配')
    card.note = asString(entry.note, 2000)
    card.saved = !!entry.saved
    card.surface = asString(entry.surface, 125)
    if (['known', 'learn'].includes(entry.pinned)) card.pinned = entry.pinned
    for (const field of [
      'created',
      'updated',
      'last',
      'due',
      'interval',
      'ease',
      'streak',
      'reviews',
      'misses',
      'lookups',
    ] as const)
      card[field] = number(entry[field])
    if (entry.stability) card.stability = number(entry.stability, 0.1, 36500)
    if (entry.difficulty) card.difficulty = number(entry.difficulty, 1, 10)
    for (const [skill, pair] of pairs(entry.skills))
      if (Object.hasOwn(skillNames, skill) && Array.isArray(pair))
        card.skills[skill as Skill] = [number(pair[0]), number(pair[1])]
    if (Array.isArray(entry.examples))
      card.examples = entry.examples
        .slice(-6)
        .map((example: any) => ({
          text: asString(example.text),
          original: asString(example.original),
          site: asString(example.site),
          surface: asString(example.surface, 125),
        }))
    data.cards[key] = card
  }
  for (const [date, sourceDay] of pairs(raw.days)) {
    if (!/^\d{4}-\d\d-\d\d$/.test(date)) continue
    const day = emptyDay()
    for (const key of Object.keys(day) as (keyof typeof day)[])
      if (key !== 'domains') day[key] = number(sourceDay[key])
    for (const [key, value] of pairs(sourceDay.domains)) day.domains[key] = number(value)
    data.days[date] = day
  }
  for (const [key, article] of pairs(raw.articles)) {
    if (!/^a:[\w-]+$/.test(key) || !Array.isArray(article.paragraphs)) throw Error('备份文章格式无效')
    const lesson: Lesson = {
      id: key,
      title: asString(article.title),
      site: asString(article.site),
      paragraphs: article.paragraphs.slice(0, 1500).map((line: unknown) => asString(line, 6000)),
      position: number(article.position),
      notes: {},
      savedAt: number(article.savedAt),
      protected: !!article.protected,
    }
    lesson.protectedLines = Array.isArray(article.protectedLines)
      ? article.protectedLines.filter(
          (position: number) =>
            Number.isSafeInteger(position) && position >= 0 && position < lesson.paragraphs.length,
        )
      : []
    for (const [position, text] of pairs(article.notes))
      if (/^\d+$/.test(position)) lesson.notes[position] = asString(text, 3000)
    data.articles[key] = lesson
  }
  for (const key of ['included', 'blocked'] as const)
    for (const [site, list] of pairs(raw[key])) data[key][site] = strings(list, 180)
  for (const [key, value] of pairs(raw.corrections))
    if (/^(s|w|site):/.test(key) && typeof value === 'string' && !sensitive(key) && !sensitive(value))
      data.corrections[key] = asString(value, 6000)
  for (const key of Object.keys(data.quality) as (keyof typeof data.quality)[])
    data.quality[key] = number(raw.quality?.[key])
  if (Array.isArray(raw.chats))
    data.chats = raw.chats
      .slice(-100)
      .map((item: any) => ({
        role: item.role === 'user' ? 'user' : 'assistant',
        text: asString(item.text, 24000),
        at: number(item.at),
      }))
  data.goalLog = strings(raw.goalLog)
  if (Array.isArray(raw.probes))
    data.probes = raw.probes
      .slice(-100)
      .map((item: any) => ({
        at: number(item.at),
        band: Math.round(number(item.band, 0, 6)),
        right: number(item.right, 0, 8),
        total: 8,
        reading: number(item.reading),
        answers: Array.isArray(item.answers)
          ? item.answers
              .slice(0, 8)
              .map((answer: any) => ({ level: number(answer.level, 0, 6), pass: answer.pass === true }))
          : [],
      }))
  if (Array.isArray(raw.trail))
    data.trail = raw.trail.slice(-90).flatMap((item: any) => {
      const text = asString(item?.text, 400),
        original = asString(item?.source, 400)
      return text && original && !sensitive(text) && !sensitive(original)
        ? [
            {
              at: number(item.at),
              text,
              source: original,
              site: asString(item.site),
              words: strings(item.words, 8),
            },
          ]
        : []
    })
  data.drills = strings(raw.drills, 400).filter((day) => /^\d{4}-\d\d-\d\d$/.test(day))
  data.changed = number(raw.changed)
  return data
}
export function mergeCards(current: Record<string, Card>, rows: string[][]) {
  let added = 0,
    skipped = 0
  for (const row of rows) {
    const [term, meaning, example, note, kind, sense] = row.map((cell) => asString(cell, 1800))
    if (
      !term ||
      term.length > 125 ||
      /^(word|term|单词|词条|表达|front|#separator:.*|#html:.*)$/i.test(term)
    ) {
      skipped++
      continue
    }
    const card = newCard(
      {
        word: term,
        meaning,
        kind: kinds.find((item) => item === kind) || (term.includes(' ') ? '短语' : '单词'),
        sense: sense || '',
      },
      { text: example || '' },
    )
    if (current[card.id]?.saved) {
      skipped++
      continue
    }
    card.note = note || ''
    if (current[card.id]) {
      const existing = current[card.id]
      existing.saved = true
      existing.meaning ||= card.meaning
      existing.note ||= card.note
      if (card.text && !existing.examples.some((example) => example.text === card.text))
        existing.examples = [...existing.examples.slice(-5), ...card.examples]
      if (!existing.text) existing.text = card.text
    } else current[card.id] = card
    added++
  }
  return { added, skipped }
}
