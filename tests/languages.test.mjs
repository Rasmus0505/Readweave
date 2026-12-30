import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { gzipSync, zipSync, zlibSync, strToU8 } from 'fflate'
import { pageTongue, shapeOf, splitSentences, tongueOf, untag } from '../src/tongue.ts'
import { initial, levelDefaults, shareOf } from '../src/model.ts'
import { plainText, readDictionary, readMdx, readTable, ripemd128 } from '../src/dictfile.ts'
import { restore } from '../src/backup.ts'
import { engineLimits, hop, renewEngines } from '../src/translator.ts'
import { selectUnits, weaveParts } from '../src/offline.ts'

globalThis.chrome = {
  runtime: { getURL: (path) => path },
  storage: { local: { get: async () => ({}), set: async () => {} } },
}
globalThis.fetch = async (url) => ({
  ok: true,
  json: async () => JSON.parse(await readFile('.cache/' + String(url).replace(/^\/?/, ''), 'utf8')),
})
const at = (level, mode = 'daily') => {
  const data = initial()
  Object.assign(data.profile, levelDefaults(level), { level, mode })
  return data
}

test('the language of a page and of its parts', () => {
  const japanese = '図書館は新しい本を買いました。子供たちはとても喜んでいます。'
  const french =
    'La ville a ouvert une nouvelle bibliothèque dans le centre, et les habitants sont très contents.'
  const german =
    'Die Stadt hat im Zentrum eine neue Bibliothek eröffnet und die Bewohner sind sehr zufrieden.'
  assert.equal(pageTongue('', japanese), 'ja')
  assert.equal(pageTongue('en', japanese), 'ja', 'a wrong lang attribute is not believed')
  assert.equal(pageTongue('', french), 'fr')
  assert.equal(pageTongue('en-US', german), 'de')
  assert.equal(pageTongue('', 'Город открыл новую библиотеку в центре.'), 'ru')
  assert.equal(pageTongue('ko', '도시는 새로운 도서관을 열었습니다.'), 'ko')
  assert.equal(
    pageTongue('fr', 'The city has opened a new library in the centre and people are very happy with it.'),
    'en',
  )
  assert.equal(
    pageTongue('ja', '这座城市在市中心开了一家新的图书馆，居民都非常高兴，孩子们每天都来看书。'),
    'zh',
  )
  assert.equal(tongueOf('検索', 'ja'), 'ja')
  assert.equal(tongueOf('検索', 'zh'), undefined)
  assert.equal(tongueOf('Accueil', 'fr'), 'fr')
  assert.equal(tongueOf('Sign in to your account', 'fr'), undefined)
  assert.equal(tongueOf('这家店叫「ラーメン」', 'zh'), undefined)
  assert.equal(tongueOf('He ordered a café au lait and a croissant.', 'en'), undefined)
  assert.equal(tongueOf(french, 'zh'), 'fr')
})
test('level decides between English and a mix', () => {
  const shape = (level, mode) => shapeOf('auto', shareOf(at(level, mode).profile))
  assert.equal(shape(1), 'mixed')
  assert.equal(shape(3), 'mixed')
  assert.equal(shape(3, 'study'), 'english')
  assert.equal(shape(4), 'english')
  assert.equal(shapeOf('off', 1), undefined)
  assert.equal(shapeOf('pair', 0.1), 'pair')
})
test('sentences are cut outside links, and tags come back as positions', () => {
  const text = 'La mairie est ouverte. Voir M. Durand. Demain, elle sera fermée toute la journée.'
  const parts = splitSentences(text, 'fr')
  assert.equal(parts.map(({ start, end }) => text.slice(start, end)).join(''), text)
  assert.ok(parts.length >= 2)
  const whole = splitSentences(text, 'fr', [{ start: 0, end: text.length }])
  assert.equal(whole.length, 1)
  const { text: plain, links } = untag('The <a2>new library</a2> is in <a1>Lyon</a1>.')
  assert.equal(plain, 'The new library is in Lyon.')
  assert.deepEqual(
    links.map(({ id, start, end }) => [id, plain.slice(start, end)]),
    [
      [2, 'new library'],
      [1, 'Lyon'],
    ],
  )
  assert.deepEqual(untag('broken <a1>tag').links, [])
})
test('a translated passage is English or a readable mix, with links in place', async () => {
  const parts = [
    {
      english: 'The city opened a <a1>new library</a1> last month.',
      chinese: '这座城市上个月开了一家<a1>新图书馆</a1>。',
    },
    { english: 'It is open every day.', chinese: '它每天都开放。' },
    {
      english: 'Many people said the building is quiet and bright.',
      chinese: '很多人说这座建筑安静又明亮。',
    },
    { english: 'Children can borrow ten books for free.', chinese: '孩子们可以免费借十本书。' },
  ]
  const english = await weaveParts(parts, at(5), 'english')
  assert.equal(english.text, parts.map((part) => untag(part.english).text).join(' '))
  assert.equal(english.text.slice(english.links[0].start, english.links[0].end), 'new library')
  assert.equal(english.parts.at(-1).end, english.text.length)
  const mixed = await weaveParts(parts, at(3), 'mixed')
  assert.match(mixed.text, /[\u3400-\u9fff]/)
  assert.match(mixed.text, /[a-z]{3}/i)
  assert.ok(!/<|[\u3400-\u9fff][a-z]|[a-z][\u3400-\u9fff]/i.test(mixed.text), mixed.text)
  assert.ok(
    ['new library', '新图书馆'].includes(mixed.text.slice(mixed.links[0].start, mixed.links[0].end)),
    mixed.text,
  )
  const button = await weaveParts([{ english: 'delete', chinese: '删除' }], at(5), 'english', true)
  assert.equal(button.text, 'Delete 删除')
  const bare = await weaveParts([{ english: 'The shop is closed.', chinese: '' }], at(1), 'mixed')
  assert.match(bare.text, /shop/, 'without a Chinese engine the English is shown')
})
test('dictionary files', async () => {
  const hex = (text) => Buffer.from(ripemd128(new TextEncoder().encode(text))).toString('hex')
  assert.equal(hex(''), 'cdf26213a150dc3ecb610f18f6b38b46')
  assert.equal(hex('abc'), 'c14a12199c66e4ba84636b0f69144c77')
  assert.equal(
    plainText('<div><b>run</b> v.<script>x()</script></div><ul><li>to move &amp; go</li></ul>'),
    'run v.\n· to move & go',
  )
  const table = readTable('word\tmeaning\nrun\t跑\\n经营\nRun\t经营').words
  assert.equal(table.get('run'), '跑\n经营')
  assert.equal(readTable('take off,"起飞, 脱下"\n').words.get('take off'), '起飞, 脱下')

  const bytes = (...list) => new Uint8Array(Buffer.concat(list.map((item) => Buffer.from(item))))
  const u32 = (value) => {
    const b = Buffer.alloc(4)
    b.writeUInt32BE(value)
    return b
  }
  const u64 = (value) => {
    const b = Buffer.alloc(8)
    b.writeBigUInt64BE(BigInt(value))
    return b
  }
  const u16 = (value) => {
    const b = Buffer.alloc(2)
    b.writeUInt16BE(value)
    return b
  }
  const body = strToU8('to go quickly 跑@@@')
  const index = bytes(strToU8('ran\0'), u32(0), u32(17), strToU8('run\0'), u32(0), u32(17))
  const files = {
    'x/t.ifo': strToU8("StarDict's dict ifo file\nversion=2.4.2\nbookname=小词典\nsametypesequence=m\n"),
    'x/t.idx': index,
    'x/t.dict.dz': gzipSync(body),
  }
  const star = await readDictionary([new File([zipSync(files)], 't.zip')])
  assert.equal(star.name, '小词典')
  assert.equal(star.words.get('run'), 'to go quickly 跑')

  // A small MDX 2.0 file with a scrambled word list, written the way MdxBuilder does.
  const pack = (data) => bytes([2, 0, 0, 0], [1, 2, 3, 4], zlibSync(data))
  const records = ['<b>run</b><br>跑；经营\0', '@@@LINK=run\r\n\0'].map((text) => strToU8(text))
  const keyBlock = pack(bytes(u64(0), strToU8('run\0'), u64(records[0].length), strToU8('ran\0')))
  const plain = pack(
    bytes(u64(2), u16(3), strToU8('run\0'), u16(3), strToU8('ran\0'), u64(keyBlock.length), u64(40)),
  )
  const key = ripemd128(bytes(plain.subarray(4, 8), [0x95, 0x36, 0, 0]))
  const hidden = plain.slice()
  for (let i = 8, last = 0x36; i < plain.length; i++) {
    const mixed = plain[i] ^ last ^ ((i - 8) & 255) ^ key[(i - 8) % 16]
    last = hidden[i] = ((mixed >> 4) | (mixed << 4)) & 255
  }
  const recordBlock = pack(bytes(...records))
  const header = Buffer.from(
    '<Dictionary GeneratedByEngineVersion="2.0" Encrypted="2" Encoding="UTF-8" Title="样本词典"/>\0',
    'utf16le',
  )
  const mdx = readMdx(
    bytes(
      u32(header.length),
      header,
      u32(0),
      u64(1),
      u64(2),
      u64(100),
      u64(hidden.length),
      u64(keyBlock.length),
      u32(0),
      hidden,
      keyBlock,
      u64(1),
      u64(2),
      u64(16),
      u64(recordBlock.length),
      u64(recordBlock.length),
      u64(records[0].length + records[1].length),
      recordBlock,
    ),
  )
  assert.equal(mdx.name, '样本词典')
  assert.equal(mdx.words.get('run'), 'run\n跑；经营')
  assert.equal(mdx.words.get('ran'), '@@@LINK=run')
  await assert.rejects(readDictionary([new File(['x'], 'a.pdf')]), /mdx/)
})
test('old looks move to the quiet ones once, and dictionary choices survive a backup', () => {
  const data = initial()
  const old = structuredClone(data)
  delete old.profile.look
  Object.assign(old.profile, { markStyle: 'marker', changeStyle: 'tint' })
  const moved = restore(old)
  assert.equal(moved.profile.markStyle, 'thread')
  assert.equal(moved.profile.changeStyle, 'line')
  Object.assign(data.profile, {
    markStyle: 'marker',
    foreignPages: 'pair',
    dicts: ['en', 'own-0a1b2c3d', '../x'],
    webDicts: ['collins', 'evil'],
  })
  const kept = restore(structuredClone(data)).profile
  assert.equal(kept.markStyle, 'marker')
  assert.equal(kept.foreignPages, 'pair')
  assert.deepEqual(kept.dicts, ['en', 'own-0a1b2c3d'])
  assert.deepEqual(kept.webDicts, ['collins'])
})

test('a relationship between two things is not cut in half', () => {
  const said = (text) =>
    selectUnits(text, at(3), [], undefined, { wanted: 1 }).map(({ start, end }) => text.slice(start, end))
  assert.ok(!said('睡眠和健康的关系非常重要').includes('健康的关系'))
  assert.ok(said('保持健康的关系很重要').includes('健康的关系'))
})

test('a translator that died is opened again, and a stuck one says so without holding up the rest', async () => {
  let opened = 0
  const use = (translate) => {
    opened = 0
    renewEngines()
    globalThis.Translator = {
      availability: async () => 'available',
      create: async () => {
        const turn = ++opened
        return { translate: (text) => translate(text, turn), destroy() {} }
      },
    }
  }
  use(async (text, turn) => {
    if (turn === 1) throw Error('gone')
    return 'Hello.'
  })
  assert.equal(await hop('Xin chào.', 'vi', 'en', false), 'Hello.')
  assert.equal(opened, 2)
  use(async () => {
    throw Error('gone')
  })
  await assert.rejects(hop('Một.', 'cs', 'en', false), /gone/)
  assert.equal(opened, 2)
  const usual = engineLimits.sentence
  engineLimits.sentence = 40
  try {
    use(() => new Promise(() => {}))
    await assert.rejects(hop('Một.', 'pl', 'en', false), /没有回应/)
    await assert.rejects(hop('Hai.', 'pl', 'en', false), /没有回应/)
    assert.equal(opened, 1, 'the second sentence does not wait again')
    use(async () => 'Two.')
    assert.equal(await hop('Hai.', 'pl', 'en', false), 'Two.')
  } finally {
    engineLimits.sentence = usual
    delete globalThis.Translator
  }
})
