import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { initial, levelDefaults, recordTrail, shareOf } from '../src/model.ts'
import { restore } from '../src/backup.ts'
import { makeLine, offlineRewrite, selectUnits, sentenceUnits } from '../src/offline.ts'
import { applyUnits, findUnits, hanCount, interfaceText } from '../src/compose.ts'
import { privateAddress } from '../src/privacy.ts'
import { agreement, faithful } from '../src/translator.ts'
import { drillItems } from '../src/trail.ts'

globalThis.chrome = { runtime: { getURL: (path) => path } }
globalThis.fetch = async (path) => new Response(await readFile('.cache/' + path))
const none = { get: () => undefined, longest: 0 }
const english = (text) => findUnits(text, none).map((unit) => unit.english)
test('whole phrases come out with the right article, number and tense', () => {
  assert.ok(english('他的新手机非常漂亮').includes('his new phone'))
  assert.ok(
    english('这个问题很重要').includes('this problem') || english('这个问题很重要').includes('this question'),
  )
  assert.ok(english('这座城市的历史').includes('this city'))
  assert.ok(english('这座城市的原因').every((unit) => !/urban/.test(unit)))
  assert.ok(english('在公园里散步').includes('in the park'))
  assert.ok(english('我们等了三个小时').some((unit) => /three hours/.test(unit)))
  assert.ok(english('气温是最高的').every((unit) => !/more high|most high/.test(unit)))
})
test('a word is left alone when it is only part of a longer one', () => {
  for (const [text, wrong] of [
    ['自定义规则', 'definition'],
    ['抗日战争', 'war'],
    ['习惯了做码农', 'habit'],
    ['内容来源于网络', 'source'],
    ['人类发展指数', 'humans'],
    ['李玉忠. 汽车概论[M]. 北京：机械工业出版社', 'Beijing'],
  ])
    assert.ok(
      !english(text).join('|').toLowerCase().includes(wrong.toLowerCase()),
      text + ' ' + english(text),
    )
})
test('figures stay exact', () => {
  assert.ok(english('共有12580万人').every((unit) => !/12580/.test(unit) || /million|万/.test(unit)))
  assert.ok(english('2026年12月29日发布').includes('December 29, 2026'))
  for (const unit of english('下午4点15分39秒')) assert.ok(!/39 seconds/.test(unit))
})
test('study mode asks for more English than daily mode, and both follow the level', () => {
  const data = initial()
  data.profile.mode = 'daily'
  const daily = shareOf(data.profile)
  data.profile.mode = 'study'
  assert.ok(shareOf(data.profile) > daily)
  const shares = [0, 1, 2, 3, 4, 5, 6].map((level) => levelDefaults(level).languageShare)
  assert.deepEqual(
    shares,
    [...shares].sort((one, two) => one - two),
  )
  assert.ok(shares[6] >= 0.85)
})
test('daily mode stays near its share and never empties the sentence of Chinese at B1', () => {
  const data = initial()
  const text =
    '这几年，越来越多的年轻人开始重新安排自己的周末。他们不再把时间花在拥挤的商场里，而是选择去公园散步，或者在家里读书。'
  const left = hanCount(offlineRewrite(text, data)) / hanCount(text)
  assert.ok(left > 0.6 && left < 1, String(left))
})
test('buttons become English, and buttons that cost something keep their Chinese', () => {
  assert.equal(interfaceText('搜索', none), 'Search')
  assert.equal(interfaceText('维生素C', none), 'Vitamin C')
  assert.match(interfaceText('IT新闻', none), /^IT News$/)
  assert.match(interfaceText('立即购买', none), /立即购买/)
  for (const label of ['删除', '确认支付', '注销账号'])
    assert.ok(!interfaceText(label, none) || interfaceText(label, none).includes(label), label)
})
test('text that runs into a link is judged together with it', async () => {
  const data = initial()
  data.profile.languageShare = 0.6
  const [unit] = selectUnits('咖啡', data)
  assert.ok(unit)
  assert.deepEqual(selectUnits('咖啡', data, [], ['', '因是一种']), [])
  const units = [{ start: 0, end: 2, english: 'coffee', weight: 1 }]
  assert.equal(applyUnits('咖啡很好喝', units), 'Coffee 很好喝')
  assert.equal(applyUnits('咖啡很好喝', units, '他说'), 'coffee 很好喝')
})
test('only translations that survive their checks are used', async () => {
  assert.equal(faithful('他没有去参加比赛', 'He went to the match'), false)
  assert.equal(faithful('一共卖出 35 辆', 'A total of 53 were sold'), false)
  assert.equal(faithful('支持企业投入高端研发', 'Support enterprises to invest in high-end research'), false)
  assert.equal(faithful('为国有企业总部所在地', 'for the headquarters of state-owned enterprises'), false)
  assert.equal(
    faithful('睡眠和健康的关系非常重要', 'The relationship between sleep and health is very important'),
    true,
  )
  assert.ok(agreement('估值不是奖励', '估值并不是奖励') > 0.8)
  assert.ok(agreement('已经很久不写了', '写作花了很长时间') < 0.75)
  const data = initial()
  data.profile.languageShare = 0.35
  const text = '专家们认为，睡眠和健康的关系非常重要。'
  const units = await sentenceUnits(text, data, async (part) =>
    /睡眠/.test(part) ? 'The relationship between sleep and health is very important' : '',
  )
  const line = await makeLine(text, data, { sentences: units })
  assert.match(line.text, /the relationship between sleep and health is very important/)
  assert.equal(
    line.pieces
      .find((piece) => /relationship/.test(line.text.slice(piece.start, piece.end)))
      .source.includes('睡眠'),
    true,
  )
})
test('mail, chat, banking and health pages count as private, and so do sites the reader adds', () => {
  for (const url of [
    'https://mail.qq.com/',
    'https://mail.google.com/mail/u/0',
    'https://web.wechat.com/',
    'https://www.icbc.com.cn/',
    'https://www.alipay.com/',
    'http://192.168.1.4/admin',
  ])
    assert.equal(privateAddress(url, '', []), true, url)
  for (const url of [
    'https://www.ithome.com/0/1.htm',
    'https://zh.wikipedia.org/wiki/银行',
    'https://sspai.com/',
  ])
    assert.equal(privateAddress(url, '', []), false, url)
  assert.equal(privateAddress('https://oa.company.example/a', '', ['company.example']), true)
})
test('a library from 0.3.0 gets the new defaults once, and later choices survive a backup', () => {
  const old = JSON.parse(JSON.stringify(initial()))
  for (const key of [
    'mode',
    'autoCollect',
    'dailyDrill',
    'rewriteUnit',
    'fullChinese',
    'autoTune',
    'studyShare',
    'simplifyEnglish',
    'localOnly',
  ])
    delete old.profile[key]
  old.profile.languageShare = 0.55
  old.profile.interfaceText = false
  delete old.trail
  delete old.drills
  const moved = restore(old)
  assert.equal(moved.profile.mode, 'daily')
  assert.equal(moved.profile.languageShare, levelDefaults(moved.profile.level).languageShare)
  assert.equal(moved.profile.interfaceText, true)
  assert.deepEqual(moved.trail, [])
  Object.assign(moved.profile, {
    mode: 'study',
    dailyDrill: false,
    localOnly: ['oa.example'],
    languageShare: 0.31,
    interfaceText: false,
  })
  const again = restore(JSON.parse(JSON.stringify(moved)))
  for (const key of ['mode', 'dailyDrill', 'languageShare', 'interfaceText'])
    assert.equal(again.profile[key], moved.profile[key])
  assert.deepEqual(again.profile.localOnly, ['oa.example'])
})
test('the daily drill uses what was read, keeps three days, and never gives the answer away', () => {
  const data = initial(),
    now = Date.now()
  const trace = (at, text, source, words) => ({ at, text, source, site: 'a.example', words })
  recordTrail(
    data,
    [trace(now - 4 * 86400000, 'Old one is here.', '旧的。', ['Old one'])],
    now - 4 * 86400000,
  )
  recordTrail(
    data,
    [
      trace(now, '他 every day 都来。', '他每天都来。', ['every day']),
      trace(now, '这很 important。', '这很重要。', ['important']),
      trace(now, '这很 important。', '这很重要。', ['important']),
    ],
    now,
  )
  assert.equal(data.trail.length, 2)
  const items = drillItems(data)
  assert.equal(items.length, 2)
  for (const item of items) {
    assert.equal(item.answers.length, 3)
    assert.equal(new Set(item.answers).size, 3)
    assert.ok(item.answers.includes(item.word))
  }
})
