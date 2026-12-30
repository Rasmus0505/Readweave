import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import {
  changes,
  coachSource,
  counts,
  dayMs,
  dueCards,
  ensureCard,
  feedback,
  gradeCard,
  initial,
  isExcluded,
  levelDefaults,
  newCard,
  recordProbe,
  retention,
  sensitive,
  summary,
} from '../src/model.ts'
import {
  correctionKey,
  grammarHints,
  lookup,
  makeLine,
  offlineRewrite,
  selectMarks,
  validChange,
} from '../src/offline.ts'
import { mergeCards, restore } from '../src/backup.ts'
import { csvRows, writeCSV, workbook } from '../src/exchange.ts'
import { unzipSync, strFromU8 } from 'fflate'

const index = JSON.parse(await readFile('.cache/dictionary/index.json', 'utf8'))
globalThis.chrome = { runtime: { getURL: (path) => path } }
globalThis.fetch = async (path) => new Response(await readFile('.cache/' + path))
const sample = 'The flight was delayed by two hours because of fog.'

test('starts private-by-default for remote content and automatic audio', () => {
  const { profile } = initial()
  assert.equal(profile.remotePages, false)
  assert.deepEqual(
    [profile.voice.lookup, profile.voice.hover, profile.voice.autoRead, profile.voice.remote],
    [false, false, false, false],
  )
  profile.excluded = ['example.org']
  assert.ok(isExcluded('mail.example.org', profile))
  assert.equal(isExcluded('myexample.org', profile), false)
})
test('original-only mode keeps the page text and maps Chinese ranges to English without remote assistance', async () => {
  const data = initial()
  const source = '了解人工智能与机器学习。'
  assert.equal(data.profile.originalOnly, false)
  data.profile.originalOnly = true
  assert.equal(restore(data).profile.originalOnly, true)
  const same = await makeLine(source, data, {
    remote: { text: 'I like reading.', reason: 'test' },
    originalOnly: true,
  })
  assert.equal(same.text, source)
  assert.ok(
    same.marks.some(
      (mark) =>
        ({ 人工智能: 'artificial intelligence', 机器学习: 'machine learning' })[
          source.slice(mark.start, mark.end)
        ] === mark.term,
    ),
  )
  assert.equal(
    (await makeLine('They make use of a map.', data, { originalOnly: true })).text,
    'They make use of a map.',
  )
  assert.equal((await makeLine('They make use of a map.', data)).text, 'They use a map.')
})
test('reading switches survive backup; older profiles preserve the original defaults', () => {
  const data = initial()
  data.profile.hoverHints = false
  data.profile.originalOnly = true
  const restored = restore(data)
  assert.equal(restored.profile.hoverHints, false)
  assert.equal(restored.profile.originalOnly, true)
  delete data.profile.hoverHints
  delete data.profile.originalOnly
  const legacy = restore(data)
  assert.equal(legacy.profile.hoverHints, true)
  assert.equal(legacy.profile.originalOnly, false)
})
test('a lemma can have independent context-specific senses', async () => {
  const data = initial()
  const river = await lookup('bank', 'We sat on the river bank.', data)
  const finance = await lookup('bank', 'I applied for a loan at the bank.', data)
  assert.notEqual(river.id, finance.id)
  assert.equal((await lookup('delayed', sample, data)).lemma, 'delay')
  assert.equal((await lookup('ran', 'He ran the business.', data)).sense, '经营')
  assert.equal((await lookup('ran', 'He ran home, but no one appeared.', data)).sense, '')
  assert.equal((await lookup('called off', sample, data)).lemma, 'call off')
  assert.equal((await lookup('__proto__', '', data)).meaning, '')
  ensureCard(data, river, { text: 'We sat on the river bank.' }).pinned = 'known'
  assert.equal((await lookup('bank', 'I visited a bank to open an account.', data)).known < 1, true)
})
test('i+1 prioritizes a near-level word, recall suppresses it, a due item returns', () => {
  const data = initial(),
    now = Date.now()
  const target = selectMarks(sample, data, index, now)[0]
  assert.equal(sample.slice(target.start, target.end), 'delayed')
  const card = newCard({ word: 'delay', sense: '交通延误' }, { text: sample }, now)
  data.cards[card.id] = card
  for (let attempt = 0; attempt < 5; attempt++) gradeCard(data, card, 3, 'recall', true, now)
  assert.ok(!selectMarks(sample, data, index, now).some((mark) => mark.id === card.id))
  assert.ok(selectMarks(sample, data, index, card.due + 10).some((mark) => mark.id === card.id))
  card.pinned = 'known'
  assert.ok(!selectMarks(sample, data, index, card.due + 10).some((mark) => mark.id === card.id))
})
test('overlapping phrases do not double-highlight; typography is preserved', () => {
  const text = 'The match was called off because of bad weather.'
  const marks = selectMarks(text, initial(), index)
  assert.equal(text.slice(marks[0].start, marks[0].end), 'called off')
  assert.ok(marks.every((mark, offset) => !offset || mark.start >= marks[offset - 1].end))
  assert.equal(
    changes('They put off the match.', 'They postponed the match.')
      .filter((part) => part.changed)
      .map((part) => part.text)
      .join(''),
    'postponed',
  )
  assert.equal(counts('中文 plus one').english, 2)
})
test('long fixed expressions and inflected collocations stay intact through lookup', async () => {
  const data = initial()
  for (const term of ['as far as I know', 'a growing body of evidence', 'at the beginning of this year']) {
    const marks = selectMarks(term, data, index)
    assert.equal(marks.length, 1)
    assert.equal(term.slice(marks[0].start, marks[0].end), term)
    assert.ok((await lookup(term, term, data)).meaning)
  }
  for (const verb of ['am', 'are', 'is', 'was', 'were']) {
    const term = `${verb} interested in`
    const [mark] = selectMarks(term, data, index)
    assert.equal(term.slice(mark.start, mark.end), term)
    assert.equal(mark.id, 'w:be interested in')
    assert.equal((await lookup(term, term, data)).id, mark.id)
  }
  const sentence = 'The match was called off.'
  const [mark] = selectMarks(sentence, data, index)
  assert.equal(sentence.slice(mark.start, mark.end), 'called off')
})
test('mastering a phrase does not shift its highlight onto a component unless that word is due', () => {
  const data = initial(),
    now = Date.now(),
    text = 'coffee shop'
  const phrase = newCard({ word: text }, { text }, now)
  phrase.pinned = 'known'
  data.cards[phrase.id] = phrase
  assert.deepEqual(selectMarks(text, data, index, now), [])
  const shop = newCard({ word: 'shop' }, { text }, now)
  shop.saved = true
  shop.due = now + dayMs
  data.cards[shop.id] = shop
  assert.deepEqual(selectMarks(text, data, index, now), [])
  const [mark] = selectMarks(text, data, index, shop.due + 1)
  assert.equal(mark.id, shop.id)
})
test('existing bilingual explanations are not translated a second time or split into smaller terms', () => {
  const data = initial()
  for (const source of [
    '人工智能（Artificial Intelligence，缩写 AI）',
    '人工智能（简称 AI）',
    '机器学习 (ML)',
    'AI（人工智能）',
    'air purifier（空气净化器）',
    '免费续杯 free refills',
    '文中的 machine learning 和机器学习。',
  ])
    assert.equal(offlineRewrite(source, data), source)
  assert.equal(
    offlineRewrite('人工智能（AI）有助于机器学习。', data),
    '人工智能（AI）有助于 machine learning。',
  )
  const once = offlineRewrite('科学家、科学家、科学家。', data)
  assert.equal(once, 'Scientists、科学家、科学家。')
  assert.equal(offlineRewrite(once, data), once)
})
test('appended punctuation does not reshuffle equivalent targets or normalize surrounding whitespace', () => {
  const data = initial()
  for (const suffix of ['', '。', '！', '……', '，', '。\n']) {
    assert.equal(offlineRewrite('机器学习和深度学习' + suffix, data), 'Machine learning 和深度学习' + suffix)
  }
  assert.equal(
    offlineRewrite('  标题：  机器学习  ，  下一行。\n', data),
    '  标题：  machine learning  ，  下一行。\n',
  )
  assert.match(
    offlineRewrite('（机器学习）是一个领域。', data),
    /^（(?:machine learning|机器学习)）是 ?(?:一个领域|a field)。$/,
  )
})
test('terms do not split occupational names, plural suffixes or labels', () => {
  const data = initial()
  Object.assign(data.profile, levelDefaults(6))
  for (const source of ['中文名', '健康码', '抗日战争']) {
    assert.equal(offlineRewrite(source, data), source)
  }
  assert.doesNotMatch(offlineRewrite('大数据分析', data), /大 data analysis/)
})
test('English simplification leaves compounds and filenames intact and keeps heading case', () => {
  const data = initial()
  assert.equal(
    offlineRewrite('The pre-purchased tickets were subsequently stored in purchased.zip.', data),
    'The pre-purchased tickets were later stored in purchased.zip.',
  )
  assert.equal(offlineRewrite('NUMEROUS TICKETS PURCHASED', data), 'MANY TICKETS BOUGHT')
  assert.equal(offlineRewrite('In the event that we arrive early, wait.', data), 'If we arrive early, wait.')
  Object.assign(data.profile, levelDefaults(4))
  assert.equal(offlineRewrite('The meeting was put off-site.', data), 'The meeting was put off-site.')
})
test('mixed-language output avoids splitting compounds and approximates progression', () => {
  const data = initial(),
    text = '这家咖啡店周末提供免费续杯。'
  assert.match(offlineRewrite(text, data), /free refills/)
  for (let band = 0; band < 7; band++) {
    Object.assign(data.profile, levelDefaults(band))
    assert.doesNotMatch(offlineRewrite('我在咖啡店喝了一杯咖啡。', data), /coffee\s*店/)
    assert.doesNotMatch(offlineRewrite('太阳能有很多用途。', data), /sun\s*能/)
    assert.equal(offlineRewrite('We put off the trip last night.', data), 'We put off the trip last night.')
  }
  assert.equal(offlineRewrite(text, data), 'This coffee shop offers free refills on weekends.')
  assert.equal(
    offlineRewrite('The meeting was put off until Friday.', data),
    'The meeting was postponed until Friday.',
  )
})
test('a rewrite that loses a figure, a negation or a name, or carries markup, is refused', async () => {
  const data = initial()
  for (const source of [
    '合同金额为 12 万元。',
    '验证码 445522',
    '本季度营收增长 12%。',
    'The drug dosage was approximately 2 mg.',
  ]) {
    const line = await makeLine(source, data, { remote: { text: 'Other text', reason: 'model' } })
    assert.notEqual(line.text, 'Other text')
    // What stands there instead still has every figure in it.
    for (const figure of source.match(/\d+/g) || []) assert.ok(line.text.includes(figure), line.text)
  }
  assert.ok(sensitive('Email: alex@example.org'))
  assert.ok(sensitive('call 138 0000 1234'))
  assert.equal(validChange('We saw 15 birds.', 'We saw 16 birds.'), false)
  assert.equal(validChange('We did not attend.', 'We attended.'), false)
  assert.equal(validChange('他没有去参加比赛。', 'He went to the match.'), false)
  assert.equal(validChange('他没有去参加比赛。', 'He did not attend the match.'), true)
  assert.equal(validChange('I saw an old tree.', '<script>run()</script>'), false)
  assert.equal(validChange('They went to Berlin.', 'They went to Rome.'), false)
  assert.equal(validChange('We work in London.', 'We have jobs in London.'), true)
})
test('personal correction outranks remote output, and an empty one keeps the original', async () => {
  const data = initial(),
    source = 'Renewable energy is useful.'
  data.corrections['s:' + source] = 'Clean energy is useful.'
  assert.equal(
    (await makeLine(source, data, { remote: { text: 'An alternative.', reason: 'remote' } })).text,
    data.corrections['s:' + source],
  )
  data.corrections['s:' + source] = ''
  assert.equal((await makeLine(source, data)).text, source)
})
test('site corrections survive a backup without appearing on another host', async () => {
  const data = initial(),
    source = 'Renewable energy is useful.'
  data.corrections[correctionKey(source, 'one.example')] = 'Clean energy is useful.'
  const saved = restore(data)
  assert.equal((await makeLine(source, saved, { site: 'one.example' })).text, 'Clean energy is useful.')
  assert.equal((await makeLine(source, saved, { site: 'two.example' })).text, source)
})
test('additional offline phrases remain intact and have a Chinese gloss', async () => {
  const data = initial()
  // The phrase holds a word a B1 reader may not know, so it waits for a stronger one.
  Object.assign(data.profile, levelDefaults(5))
  const line = await makeLine(
    '家里还缺一台空气净化器，因为最近外面的空气一直不太好，孩子晚上总是咳嗽，睡得也不踏实。',
    data,
  )
  assert.match(line.text, /air purifier/)
  assert.ok(
    line.pieces.some(
      (piece) =>
        line.text.slice(piece.start, piece.end) === 'an air purifier' && piece.source.includes('空气净化器'),
    ),
  )
  assert.equal((await lookup('air purifier', line.text, data)).meaning, '空气净化器')
})
test('checking original or reporting a poor rewrite does not lower ability', () => {
  const data = initial(),
    before = structuredClone(data.profile)
  feedback(data, 'verify')
  feedback(data, 'wrong')
  assert.deepEqual(data.profile, before)
  feedback(data, 'difficult')
  assert.ok(data.profile.languageShare < before.languageShare)
  assert.ok(data.profile.aid > before.aid)
  assert.ok(grammarHints(sample).some((item) => item.type === '被动语态'))
})
test('spaced schedule, forgetting, separate skill evidence, no arbitrary mastery from exposure', () => {
  const data = initial(),
    now = Date.now(),
    card = newCard({ word: 'independent' }, { text: 'Independent research matters.' }, now)
  data.cards[card.id] = card
  gradeCard(data, card, 0, 'read', false, now)
  assert.equal(card.due, now + 300000)
  assert.equal(dueCards(data, now + 250000).length, 0)
  gradeCard(data, card, 2, 'recall', true, card.due)
  assert.ok(card.interval >= 1 && card.interval < 10)
  assert.ok(retention(card, card.last) > retention(card, card.last + 7 * dayMs))
  assert.equal(summary(data).totals.checks, 1)
  assert.deepEqual(card.skills, { read: [0, 1], recall: [1, 1] })
  assert.equal(card.skills.speak, undefined)
})
test('reading difficulty overrides a known pin once and allows relearning', () => {
  for (const grade of [0, 1]) {
    const data = initial(),
      now = Date.now(),
      card = newCard({ word: 'delay', sense: '交通延误' }, { text: sample }, now)
    data.cards[card.id] = card
    card.pinned = 'known'
    gradeCard(data, card, grade, 'read', false, now)
    assert.equal(card.pinned, undefined)
    assert.deepEqual(dueCards(data, card.due), [card])
    for (let attempt = 0; attempt < 6; attempt++) gradeCard(data, card, 3, 'recall', true, card.due)
    assert.ok(retention(card, card.last) > 0.81)
    assert.ok(!selectMarks(sample, data, index, card.last).some((mark) => mark.id === card.id))
  }
})
test('teacher consent is scoped to a tab, article and exact selection, not just a title', () => {
  const lesson = {
    id: 'a:example',
    site: 'example.org',
    title: 'Example',
    sourceTab: 9,
    position: 0,
    paragraphs: ['A short paragraph.', 'x'.repeat(6100)],
  }
  const focus = { context: { text: 'A short paragraph.' }, selection: 'short' }
  const snap = { tabId: 9, url: 'https://example.org/post', lesson, focus }
  const source = coachSource(snap)
  assert.equal(source.source, 'short')
  assert.equal(source.article.length, 6000)
  assert.equal(coachSource(structuredClone(snap)).identity, source.identity)
  for (const patch of [
    { tabId: 10 },
    { url: 'https://example.org/other' },
    { lesson: { ...lesson, id: 'a:other' } },
    { lesson: { ...lesson, paragraphs: ['Changed body'] } },
    { focus: { ...focus, selection: 'paragraph' } },
  ]) {
    assert.notEqual(coachSource({ ...snap, ...patch }).identity, source.identity)
  }
})
test('placement history and constrained restoration do not grant cloud access', () => {
  const data = initial()
  recordProbe(
    data,
    Array.from({ length: 8 }, (_, position) => ({ level: position % 6, pass: position < 5 })),
  )
  data.profile.remotePages = true
  data.profile.voice.remote = true
  data.corrections['s:Something changed.'] = 'Email: reader@example.org'
  const safe = restore({ ...data, config: { providers: [{ key: 'private-fixture' }] } })
  assert.deepEqual(safe.corrections, {})
  assert.equal(safe.probes[0].right, 5)
  assert.equal(safe.profile.remotePages, false)
  assert.equal(safe.profile.voice.remote, false)
  assert.equal('config' in safe, false)
  assert.throws(() => restore({ schema: 1, cards: {} }))
  assert.throws(() => restore({ ...data, cards: { 'w:old': { word: 'new', skills: {}, id: 'w:old' } } }))
})
test('tabular migration preserves quotes and unicode, skips duplicates, exports plain spreadsheet values', () => {
  const data = initial(),
    rows = [
      ['word', 'meaning', 'example'],
      ['call off', '取消,暂停', 'He said "stop".\nNow.'],
      ['call off', '重复', ''],
    ]
  assert.deepEqual(csvRows(writeCSV(rows)), rows)
  assert.deepEqual(mergeCards(data.cards, rows), { added: 1, skipped: 2 })
  assert.equal(restore(data).cards['w:call off'].meaning, '取消,暂停')
  assert.throws(() => csvRows('"unterminated'))
  assert.match(writeCSV([['=1+2']]), /\x27=1\+2/)
  const files = unzipSync(workbook([['=1+2', '你好 & hello']]))
  assert.match(strFromU8(files['xl/worksheets/sheet1.xml']), /你好 &amp; hello/)
  assert.doesNotMatch(strFromU8(files['xl/worksheets/sheet1.xml']), /<f>/)
})
