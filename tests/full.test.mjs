import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import {
  gradeCard,
  feedback,
  initial,
  levelDefaults,
  newCard,
  nextMode,
  recordProbe,
  shareOf,
} from '../src/model.ts'
import { restore } from '../src/backup.ts'
import { withDefaults } from '../src/store.ts'
import { figuresKept } from '../src/translator.ts'
import { shapeOf, untag } from '../src/tongue.ts'
import { planKey, selectUnits, sentenceUnits, weaveParts } from '../src/offline.ts'

globalThis.chrome = {
  runtime: { getURL: (path) => path },
  storage: { local: { get: async () => ({}), set: async () => {} } },
}
globalThis.fetch = async (url) => ({
  ok: true,
  json: async () => JSON.parse(await readFile('.cache/' + String(url).replace(/^\/?/, ''), 'utf8')),
})
const before07 = (patch = {}) => {
  const { studyShare, rewriteUnit, fullChinese, autoTune, ...profile } = initial().profile
  return { ...profile, sentenceEngine: true, ...patch }
}

test('settings and backups from 0.6.0 read the same after the update', () => {
  for (const load of [
    (profile) => withDefaults({ profile }).profile,
    (profile) => restore({ ...initial(), profile }).profile,
  ]) {
    const plain = load(before07({ languageShare: 0.24, mode: 'study' }))
    assert.equal(shareOf(plain), 0.36)
    assert.equal(shareOf({ ...plain, mode: 'daily' }), 0.24)
    assert.equal(plain.rewriteUnit, 'auto')
    assert.equal(plain.autoTune, true)
    assert.ok(!('sentenceEngine' in plain))
    assert.equal(load(before07({ sentenceEngine: false })).rewriteUnit, 'words')
    assert.equal(load(before07({ languageShare: 0.9 })).studyShare, 1)
  }
  const chosen = initial()
  Object.assign(chosen.profile, {
    mode: 'full',
    languageShare: 0.45,
    studyShare: 0.7,
    rewriteUnit: 'sentences',
    fullChinese: 'blur',
    autoTune: false,
  })
  for (const profile of [restore(chosen).profile, withDefaults(chosen).profile])
    for (const key of ['mode', 'languageShare', 'studyShare', 'rewriteUnit', 'fullChinese', 'autoTune'])
      assert.equal(profile[key], chosen.profile[key], key)
  const odd = restore({ ...chosen, profile: { ...chosen.profile, mode: 'x', fullChinese: 'x' } }).profile
  assert.deepEqual([odd.mode, odd.fullChinese], ['daily', 'hover'])
})
test('three modes in a circle, and other languages follow full English', () => {
  assert.deepEqual(['daily', 'study', 'full'].map(nextMode), ['study', 'full', 'daily'])
  assert.equal(shapeOf('auto', 0.1, 'english'), 'english')
  assert.equal(shapeOf('auto', 0.1, 'pair'), 'pair')
  assert.equal(shapeOf('mixed', 0.1, 'english'), 'mixed')
  assert.equal(shapeOf('off', 0.1, 'english'), undefined)
  const { profile } = initial()
  const keys = ['hover', 'below'].map((fullChinese) => planKey({ ...profile, mode: 'full', fullChinese }))
  assert.notEqual(keys[0], keys[1], 'a page is drawn again')
})
test('values set by hand stay put until the reader says otherwise', () => {
  const amounts = ({ profile }) => [
    profile.languageShare,
    profile.studyShare,
    profile.lexical,
    profile.syntax,
  ]
  for (const autoTune of [true, false]) {
    const data = initial()
    data.profile.autoTune = autoTune
    const start = amounts(data)
    const card = newCard({ word: 'ledger', meaning: '账本' }, { text: 'A ledger.' })
    data.cards[card.id] = card
    gradeCard(data, card, 0, 'read', true)
    data.probes.push({ at: 0, band: 3, right: 4, total: 8, reading: -500, answers: [] })
    recordProbe(
      data,
      Array.from({ length: 8 }, () => ({ level: 5, pass: true })),
    )
    if (autoTune) assert.notDeepEqual(amounts(data), start)
    else assert.deepEqual(amounts(data), start)
    const now = amounts(data)
    feedback(data, 'difficult')
    amounts(data).forEach((value, index) => assert.ok(value < now[index]))
  }
})
test('words only, whole sentences, or a mix', async () => {
  const text = '专家们认为，睡眠和健康的关系非常重要。这个城市的经济发展很快，很多年轻人选择在这里工作。'
  const run = async (rewriteUnit) => {
    const data = initial()
    Object.assign(data.profile, levelDefaults(5), { rewriteUnit })
    const said = await sentenceUnits(text, data, async (part) =>
      /睡眠/.test(part) ? 'The relationship between sleep and health is very important' : '',
    )
    return { said, all: selectUnits(text, data, said), alone: selectUnits(text, data) }
  }
  const [auto, whole] = [await run('auto'), await run('sentences')]
  assert.equal(whole.said.length, 1)
  assert.deepEqual(whole.all, whole.said, 'no loose phrases beside a whole sentence')
  assert.ok(auto.all.length > auto.said.length)
  assert.ok(whole.alone.length, 'phrases still stand in where no sentence fits')
})
test('figures survive a Chinese sentence, however English spells them', () => {
  for (const [source, english] of [
    ['会议在12月25日下午3点开始', 'The meeting starts at 3 p.m. on December 25'],
    ['全年销量达到3.5万台', 'Annual sales reached 35,000 units'],
    ['价格是1,299元', 'The price is 1299 yuan'],
    ['比赛15:30开始', 'The match starts at 3:30 p.m.'],
    ['他买了2本书', 'He bought two books'],
    ['没有数字的一句话', 'A sentence without figures'],
  ])
    assert.equal(figuresKept(source, english), true, source)
  assert.equal(figuresKept('价格是1299元', 'The price is 129 yuan'), false)
  assert.equal(figuresKept('增长了8%', 'It has grown'), false)
})
test('a page in English keeps the Chinese at hand and on buttons that matter', async () => {
  const data = initial()
  const button = await weaveParts([{ english: 'delete', chinese: '删除' }], data, 'english', true)
  assert.equal(button.text, 'Delete 删除')
  const source = '价格是<a1>1299元</a1>。'
  const kept = await weaveParts(
    [
      { english: 'The library opened last week.', chinese: '图书馆上周开门了。' },
      { english: source, chinese: source },
    ],
    data,
    'english',
  )
  assert.equal(kept.text, 'The library opened last week. 价格是 1299元。', 'an unsafe sentence is left alone')
  assert.equal(kept.parts[0].chinese, '图书馆上周开门了。')
  assert.equal(kept.links.length, 1)
})
test('a tag the translator damaged leaves no trace in the text', () => {
  for (const tagged of [
    'See A3>the book</a3> now',
    'See <a3>the book/a3> now',
    'See <a3 the book</a3> now',
  ]) {
    const { text, links } = untag(tagged)
    assert.equal(text.replace(/ +/g, ' '), 'See the book now', tagged)
    assert.equal(links.length, 1)
  }
  assert.equal(untag('Vitamin A3 is sold at a5 paper size').text, 'Vitamin A3 is sold at a5 paper size')
})
