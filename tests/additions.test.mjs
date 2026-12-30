import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import {
  compareDictation,
  dayMs,
  gradeCard,
  initial,
  newCard,
  schedule,
  upcoming,
  wordsIn,
} from '../src/model.ts'
import { suggest } from '../src/offline.ts'
import { readStream } from '../src/remote.ts'
import { lessonMarkdown, paragraphsOf, subtitleText } from '../src/exchange.ts'

const stored = {}
globalThis.chrome = {
  runtime: { getURL: (path) => path },
  storage: {
    local: {
      get: async () => structuredClone(stored),
      set: async (values) => {
        writes.push(Object.keys(values))
        Object.assign(stored, structuredClone(values))
      },
      remove: async (keys) => keys.forEach((key) => delete stored[key]),
    },
  },
}
const writes = []
globalThis.fetch = async (path) => new Response(await readFile('.cache/' + path))
const { load, replace, write } = await import('../src/store.ts')
const card = (word) => newCard({ word, meaning: '释义' }, { text: word, site: 'example.com' })

test('better answers wait longer, and forgetting brings a card back within the hour', () => {
  const now = Date.now()
  const item = Object.assign(card('subtle'), { reviews: 3, last: now - 6 * dayMs, interval: 6 })
  const [again, hard, good, easy] = [0, 1, 2, 3].map((grade) => schedule(item, grade, now).interval)
  assert.ok(again < 1 / 24 && again < hard && hard < good && good < easy, [again, hard, good, easy].join())
  assert.ok(schedule(item, 2, now, 0.95).interval < schedule(item, 2, now, 0.85).interval)
})
test('repeated success spaces reviews out and stays finite', () => {
  const data = initial()
  data.cards.one = { ...card('curb'), id: 'one', saved: true }
  let now = Date.now(),
    last = 0
  for (let round = 0; round < 12; round++) {
    gradeCard(data, data.cards.one, 2, 'recall', false, now)
    const { interval } = data.cards.one
    assert.ok(Number.isFinite(interval) && interval >= last, `${interval} after ${last}`)
    last = interval
    now = data.cards.one.due
  }
  assert.ok(last > 100)
})
test('one missed word does not mark the rest of a dictation wrong', () => {
  const result = compareDictation('We decided to walk home instead.', 'we decided walk home instead')
  assert.deepEqual(
    result.words.filter((item) => !item.right).map((item) => item.word),
    ['to'],
  )
  assert.equal(result.right, 5)
  assert.equal(result.exact, false)
  assert.equal(compareDictation('Walk home.', 'walk home').exact, true)
  assert.equal(compareDictation('Walk home.', '').right, 0)
})
test('accented and hyphenated words stay whole', () => {
  assert.deepEqual(wordsIn('The café’s trade-off, naïve?'), ['The', 'café’s', 'trade-off', 'naïve'])
})
test('forecast counts overdue cards today and ignores mastered ones', () => {
  const data = initial(),
    now = new Date().setHours(12, 0, 0, 0)
  const add = (id, due, extra) => (data.cards[id] = { ...card(id), id, saved: true, due, ...extra })
  add('late', now - 5 * dayMs)
  add('soon', now + dayMs)
  add('known', now, { pinned: 'known' })
  add('far', now + 60 * dayMs)
  assert.deepEqual(upcoming(data, 3, now), [1, 1, 0])
})
test('suggestions put base forms first, accept Chinese and forgive a typo', async () => {
  const words = (await suggest('commu')).map((item) => item.word)
  assert.ok(words.indexOf('community') < words.indexOf('communities') || !words.includes('communities'))
  assert.ok(words.includes('community'))
  assert.ok((await suggest('免费续杯')).some((item) => item.word === 'free refills'))
  assert.ok((await suggest('sustainble')).some((item) => item.word === 'sustainable' && item.close))
  assert.deepEqual(await suggest('  '), [])
})
test('a 0.2.0 library moves to separate keys without losing anything', async () => {
  const old = initial()
  for (const word of ['adverse', 'curb', 'meander'])
    old.cards['w:' + word] = { ...card(word), id: 'w:' + word }
  old.articles['a:1'] = { id: 'a:1', title: 'One', paragraphs: ['Text'], notes: { 0: 'note' } }
  old.days['2026-12-01'] = { english: 40 }
  old.chats = [{ role: 'user', text: 'hi', at: 1 }]
  delete old.profile.theme
  Object.assign(stored, { data: old })
  const first = await load()
  assert.equal(first.data.profile.theme, initial().profile.theme)
  assert.equal(stored.data.cards, undefined)
  const again = await load()
  assert.deepEqual(again.data.cards, old.cards)
  assert.deepEqual(again.data.articles, old.articles)
  assert.deepEqual(again.data.days, old.days)
  assert.deepEqual(again.data.chats, old.chats)
})
test('changing one card writes one shard; deleting an article removes its key', async () => {
  const { data } = await load()
  writes.length = 0
  data.cards['w:curb'].note = 'new'
  await write(data, new Set(['card:w:curb']))
  assert.equal(writes[0].filter((key) => key.startsWith('cards:')).length, 1)
  assert.equal((await load()).data.cards['w:curb'].note, 'new')
  assert.equal(Object.keys((await load()).data.cards).length, 3)
  delete data.articles['a:1']
  await write(data, new Set(['article:a:1']))
  assert.equal('article:a:1' in stored, false)
  await replace(initial())
  assert.deepEqual((await load()).data.cards, {})
})
const body = (chunks) =>
  new ReadableStream({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(chunk)
      controller.close()
    },
  })
const bytes = (text) => new TextEncoder().encode(text)
test('streams are read across broken chunks for three protocols', async () => {
  const seen = []
  const line = bytes('data: {"choices":[{"delta":{"content":"你好"}}]}\n\n')
  const openai = await readStream(
    body([
      line.slice(0, 41),
      line.slice(41),
      bytes('data: {"choices":[{"delta":{"content":"!"}}],"usage":{"total_tokens":9}}\n\ndata: [DONE]'),
    ]),
    (text) => seen.push(text),
  )
  assert.deepEqual([openai, seen], [{ text: '你好!', tokens: 9 }, ['你好', '你好!']])
  const claude = await readStream(
    body([
      bytes(
        'event: message_start\ndata: {"type":"message_start","message":{"usage":{"input_tokens":5}}}\n\ndata: {"type":"content_block_delta","delta":{"text":"Hi"}}\n\ndata: {"type":"message_delta","usage":{"output_tokens":3}}\n\n',
      ),
    ]),
    () => {},
  )
  assert.deepEqual(claude, { text: 'Hi', tokens: 8 })
  const gemini = await readStream(
    body([
      bytes(
        'data: {"candidates":[{"content":{"parts":[{"text":"think","thought":true},{"text":"Yes"}]}}]}\r\n',
      ),
    ]),
    () => {},
  )
  assert.equal(gemini.text, 'Yes')
})
test('a stream that reports an error or says nothing fails', async () => {
  await assert.rejects(
    readStream(body([bytes('data: {"error":{"message":"quota"}}\n')]), () => {}),
    /quota/,
  )
  await assert.rejects(
    readStream(body([bytes('data: [DONE]\n')]), () => {}),
    /没有收到/,
  )
})
test('PDF line breaks are joined, ordinary lines are kept', () => {
  const pdf = `The committee agreed that the original propo-
sal should be examined again before any of the
members made a public statement about the plan
and its possible effects on the local schools.

A second paragraph begins here and also runs over
several lines because the page was rather narrow
for text of this size.`
  const result = paragraphsOf(pdf)
  assert.equal(result.length, 2)
  assert.match(result[0], /original proposal should be examined again before any of the members/)
  assert.deepEqual(paragraphsOf('第一段。\n第二段。\n\nThird.'), ['第一段。', '第二段。', 'Third.'])
})
test('subtitles become text without numbers, timing or styling', () => {
  const text = subtitleText(
    'WEBVTT\n\nNOTE internal\n\n1\n00:00:01.000 --> 00:00:02.000\n<i>Hello</i>\nthere.\n\n2\n00:00:03,000 --> 00:00:04,000\n{\\an8}General idea.',
  )
  assert.equal(text, 'Hello there. General idea.')
})
test('exported Markdown keeps the source and notes', () => {
  const text = lessonMarkdown({
    title: 'T',
    site: 'a.example',
    paragraphs: ['One.', 'Two.'],
    notes: { 1: 'x\ny' },
  })
  assert.equal(text, '# T\n\n来源：a.example\n\nOne.\n\nTwo.\n\n> x\n> y\n')
})
