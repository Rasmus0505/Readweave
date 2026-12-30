// Pages in other languages: English for good readers, a mix for others, links and buttons intact, dictionaries.
import { launch, closeWelcome } from './launch.mjs'
import { mkdir } from 'node:fs/promises'
import { strToU8, zipSync } from 'fflate'
import assert from 'node:assert/strict'
const { ctx, root, worker } = await launch({
  hosts: ['https://*.example.invalid/*'],
  viewport: { width: 1000, height: 860 },
})
const shots = '.cache/shots-lang'
await mkdir(shots, { recursive: true })
const errors = []
// Hand-written translations, keyed by the text without its link tags.
const english = {
  市立図書館が新しくなりました: 'The city library has been renewed',
  '先月、市立図書館が駅前に移転しました。':
    'Last month, <a1>the city library</a1> moved to the station square.',
  '新しい建物は明るくて静かなので、毎日多くの人が訪れています。':
    'The new building is bright and quiet, so many people visit it every day.',
  '子供たちは一度に十冊まで本を借りることができます。': 'Children can borrow up to ten books at a time.',
  '窓際の席は人気があり、週末には朝から列ができます。':
    'The seats by the window are popular, and people line up from the morning on weekends.',
  '館長は「ここで友達と話してもいいのです」と話しています。':
    'The director says, "You can talk with your friends here."',
  '二階にはカフェがあり、コーヒーを飲みながら本を読めます。':
    'There is a cafe on the second floor, where you can read while drinking coffee.',
  '詳しい利用案内は公式サイトをご覧ください。':
    'Please see <a1>the official website</a1> for details on how to use it.',
  ホーム: 'home',
  検索: 'search',
  ログイン: 'log in',
  削除: 'delete',
  'Une bibliothèque pour tout le quartier': 'A library for the whole neighbourhood',
  'La nouvelle bibliothèque a ouvert ses portes la semaine dernière.':
    '<a1>The new library</a1> opened its doors last week.',
  'Les habitants du quartier peuvent y emprunter des livres gratuitement.':
    'Local residents can borrow books there for free.',
  'Elle est ouverte tous les jours, sauf le lundi.': 'It is open every day except Monday.',
}
const chinese = {
  'The city library has been renewed': '市立图书馆焕然一新',
  'Last month, the city library moved to the station square.': '上个月，<a1>市立图书馆</a1>搬到了车站广场。',
  'The new building is bright and quiet, so many people visit it every day.':
    '新建筑明亮又安静，所以每天有很多人来。',
  'Children can borrow up to ten books at a time.': '孩子们一次最多可以借十本书。',
  'The seats by the window are popular, and people line up from the morning on weekends.':
    '靠窗的座位很受欢迎，周末从早上就有人排队。',
  'The director says, "You can talk with your friends here."': '馆长说：“在这里可以和朋友聊天。”',
  'There is a cafe on the second floor, where you can read while drinking coffee.':
    '二楼有一家咖啡馆，可以一边喝咖啡一边看书。',
  'Please see the official website for details on how to use it.': '使用方法请看<a1>官方网站</a1>。',
  home: '首页',
  search: '搜索',
  'log in': '登录',
  delete: '删除',
}
const style =
  '<!doctype html><meta charset=utf-8><style>body{font:17px/1.9 sans-serif;max-width:700px;margin:30px auto;color:#222}nav{display:flex;gap:18px;font-size:15px}#remove{width:130px}#login{width:72px}nav button{overflow:hidden;white-space:nowrap}img{width:40px;height:20px}</style>'
const pages = {
  vi: `<html lang=vi-VN>${style}<title>Tư vấn</title><article><p id=one>Chào các bác, như tiêu đề em xin tư vấn cấu hình PC với mục đích chính là chạy AI local.<br>Lần đầu đăng bài có thể còn nhiều sai sót mong các bác nhẹ nhàng.</p><p id=two>Để có thể chạy được thì bác cần nhiều tiền hơn. Bác có thể mua máy cũ để tiết kiệm.</p></article>`,
  ja: `<html lang=ja>${style}<title>市立図書館が新しくなりました</title><nav><a href="/home">ホーム</a><a href="/find">検索</a><button id=login>ログイン</button><button id=remove>削除</button></nav><article><h1><a href="/story">市立図書館が新しくなりました</a></h1><p id=one>先月、<a id=link href="/library">市立図書館</a>が駅前に移転しました。新しい建物は明るくて静かなので、毎日多くの人が訪れています。<img alt="" src="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='40' height='20'%3E%3Crect width='40' height='20' rx='3' fill='%23dfe5e0'/%3E%3C/svg%3E"></p><p id=two>子供たちは一度に十冊まで本を借りることができます。窓際の席は人気があり、週末には朝から列ができます。</p><p id=three>館長は「ここで友達と話してもいいのです」と話しています。二階にはカフェがあり、コーヒーを飲みながら本を読めます。</p><p id=four>詳しい利用案内は<a href="/site">公式サイト</a>をご覧ください。</p><p id=english>This paragraph is already in English and it should stay as it is.</p><pre>設定 = 1</pre></article>`,
  fr: `<html>${style}<title>Une bibliothèque</title><article><h1>Une bibliothèque pour tout le quartier</h1><p id=one><a id=link href="/library">La nouvelle bibliothèque</a> a ouvert ses portes la semaine dernière. Les habitants du quartier peuvent y emprunter des livres gratuitement.</p><p id=two>Elle est ouverte tous les jours, sauf le lundi.</p></article>`,
}
const install = (from) =>
  worker.evaluate(
    ({ english, chinese, from }) => {
      const bare = (text) => text.replace(/<[^>]*>/g, '')
      globalThis.asked = []
      globalThis.Translator = {
        availability: async ({ sourceLanguage: source }) =>
          ['zh', 'en', ...from].includes(source) ? 'available' : 'downloadable',
        create: async ({ sourceLanguage: source, targetLanguage: target }) => ({
          translate: async (text) => {
            globalThis.asked.push([source, target, text])
            const table = source === 'en' ? chinese : english
            return table[bare(text).trim()] || (target === 'zh' ? '中文' : 'English words')
          },
        }),
      }
    },
    { english, chinese, from },
  )
try {
  await closeWelcome(ctx)
  await install([])
  await ctx.route('https://*.example.invalid/**', (route) =>
    route.fulfill({
      contentType: 'text/html; charset=utf-8',
      body: route.request().url().endsWith('/vi')
        ? pages.vi
        : route.request().url().includes('/fr')
          ? pages.fr
          : pages.ja,
    }),
  )
  const ui = await ctx.newPage()
  ui.on('pageerror', (error) => errors.push('ui ' + error.message))
  await ui.goto(root + 'center.html#home')
  const ask = async (type, fields = {}) => {
    const reply = await ui.evaluate((message) => chrome.runtime.sendMessage(message), { type, ...fields })
    assert.ok(reply.ok, type + ' ' + reply.error)
    return reply.value
  }
  const until = async (test, label) => {
    for (let attempt = 0; attempt < 60; attempt++) {
      if (await test()) return
      await new Promise((resolve) => setTimeout(resolve, 100))
    }
    throw Error('timed out: ' + label)
  }
  await ask('profile', { patch: { initialized: true, level: 5 } })
  await ask('everywhere', { on: true })
  const page = await ctx.newPage()
  page.on('pageerror', (error) => errors.push('page ' + error.message))
  await page.goto('https://news.example.invalid/ja')
  const before = await page.evaluate(() => document.body.innerHTML)
  const cdp = await ctx.newCDPSession(page)
  const overlay = async () => {
    const { root: top } = await cdp.send('DOM.getDocument', { depth: -1, pierce: true })
    const texts = []
    const walk = (node, inside) => {
      const own = inside || node.localName === 'rw-assistant'
      if (own && node.nodeType === 3 && !node.nodeValue.includes(':host')) texts.push(node.nodeValue)
      for (const child of [...(node.children || []), ...(node.shadowRoots || [])]) walk(child, own)
    }
    walk(top, false)
    return texts.join('')
  }
  const seen = (selector) =>
    page.evaluate(
      (selector) => document.querySelector(selector).innerText.replace(/\s+/g, ' ').trim(),
      selector,
    )

  // Without the language pack the page stays as it is and says what is missing.
  await until(async () => (await overlay()).includes('下载日语翻译'), 'download offered')
  assert.equal(
    await seen('#two'),
    '子供たちは一度に十冊まで本を借りることができます。窓際の席は人気があり、週末には朝から列ができます。',
  )
  await page.screenshot({ path: shots + '/missing.png' })
  const pack = await ctx.newPage()
  await pack.goto(root + 'center.html#pack/ja')
  await pack.getByText('让日语网页变成英语').waitFor()
  await pack.screenshot({ path: shots + '/pack.png' })
  await pack.close()
  console.log('PASS a missing language pack is offered, and the page is left alone')

  await install(['ja', 'fr'])
  await ask('engine')
  await until(async () => /Children can borrow/.test(await seen('#two')), 'English page')
  assert.equal(
    await seen('#one'),
    'Last month, the city library moved to the station square. The new building is bright and quiet, so many people visit it every day.',
  )
  assert.equal(await seen('#link'), 'the city library')
  assert.equal(await page.locator('#link').getAttribute('href'), '/library')
  assert.equal(await seen('h1 a'), 'The city library has been renewed')
  assert.equal(await seen('#remove'), 'Delete 删除')
  assert.equal(await page.locator('#one img').count(), 1)
  assert.equal(await seen('#english'), 'This paragraph is already in English and it should stay as it is.')
  assert.equal(await seen('pre'), '設定 = 1')
  const size = await page.evaluate(() => document.querySelector('#login').getBoundingClientRect().width)
  assert.equal(size, 72)
  assert.match(await overlay(), /日语 → 英语/)
  await page.screenshot({ path: shots + '/english.png' })
  console.log('PASS a Japanese page reads as English, with links, images and buttons in place')

  const box = await page.evaluate(() => {
    const walker = document.createTreeWalker(document.querySelector('#two'), NodeFilter.SHOW_TEXT)
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const at = node.data.indexOf('borrow')
      if (at < 0) continue
      const range = document.createRange()
      range.setStart(node, at)
      range.setEnd(node, at + 6)
      const { left, top, width, height } = range.getBoundingClientRect()
      return [left + width / 2, top + height / 2]
    }
  })
  await page.mouse.move(box[0] - 30, box[1])
  await page.mouse.move(...box, { steps: 4 })
  await until(async () => /孩子们一次最多可以借十本书/.test(await overlay()), 'meaning of the sentence')
  const card = await overlay()
  assert.match(card, /子供たちは一度に/)
  assert.match(card, /borrow/)
  await until(async () => /借/.test(await overlay()), 'gloss')
  await page.waitForTimeout(300)
  await page.screenshot({ path: shots + '/hover.png' })
  await page.mouse.move(5, 5)
  console.log('PASS hovering shows the word, the sentence in Chinese and the original')

  await ask('profile', { patch: { level: 3 } })
  await until(
    async () =>
      /[\u3400-\u9fff].*[a-z]{3}|[a-z]{3}.*[\u3400-\u9fff]/i.test(await seen('article')) &&
      /孩子们|靠窗|馆长/.test(await seen('article')),
    'mixed page',
  )
  await until(async () => /日语 → 中英混排/.test(await overlay()), 'label')
  await page.waitForTimeout(900)
  const mixed = await seen('article')
  assert.ok(!/[\u3040-\u30ff]/.test(mixed.replace('設定 = 1', '')), mixed)
  await page.screenshot({ path: shots + '/mixed.png' })
  console.log('PASS the same page is a Chinese and English mix at B1:', mixed.slice(0, 160))

  await ask('shape', { shape: 'pair' })
  await until(async () => (await page.locator('[data-rw-translation]').count()) >= 4, 'pairs')
  assert.match(await seen('#two'), /at a time\..*孩子们一次最多/)
  await page.screenshot({ path: shots + '/pair.png' })

  // The site changes its own text while ours is showing.
  await page.evaluate(() => {
    document.querySelector('#two [data-rw-original]').firstChild.data =
      '子供たちは一度に十冊まで本を借りることができます。'
  })
  await until(
    async () => !/window/.test(await seen('#two')) && /ten books/.test(await seen('#two')),
    'site update',
  )
  await page.evaluate(() => {
    const extra = document.createElement('p')
    extra.id = 'extra'
    extra.textContent = '子供たちは一度に十冊まで本を借りることができます。'
    document.querySelector('#one').after(extra)
  })
  await until(async () => /ten books/.test(await seen('#extra')), 'late paragraph')
  await page.evaluate(() => {
    document.querySelector('#extra').remove()
    document.querySelector('#two').textContent =
      '子供たちは一度に十冊まで本を借りることができます。窓際の席は人気があり、週末には朝から列ができます。'
  })
  await page.waitForTimeout(700)

  await ask('shape', { shape: 'off' })
  await until(async () => (await page.locator('[data-rw-foreign]').count()) === 0, 'off')
  assert.equal(await page.evaluate(() => document.body.innerHTML), before)
  console.log('PASS late text is handled, and switching off restores the exact page')

  await ask('shape', { shape: 'auto' })
  await ask('profile', { patch: { level: 5 } })
  await page.goto('https://news.example.invalid/fr')
  await until(async () => /opened its doors/.test(await seen('#one')), 'French')
  assert.equal(await seen('#link'), 'The new library')
  await page.screenshot({ path: shots + '/french.png' })
  const sent = await worker.evaluate(() => globalThis.asked)
  assert.ok(
    sent.every(([from, , text]) => from !== 'zh' || /[\u3400-\u9fff]/.test(text)),
    'nothing went through the wrong engine',
  )
  console.log('PASS French works without a lang attribute')

  // The browser says the pack is ready, but nothing comes back. The page has to say so and recover on request.
  const breakdown = (fail) =>
    worker.evaluate((fail) => {
      const before = (globalThis.usual ??= globalThis.Translator)
      globalThis.Translator = {
        availability: async () => 'available',
        create: async (options) => {
          if (options.sourceLanguage !== 'vi') return before.create(options)
          return {
            translate: async () => {
              if (fail) throw Error('Other generic failures occurred.')
              return 'I want to build a computer.'
            },
          }
        },
      }
    }, fail)
  await breakdown(true)
  const viet = await ctx.newPage()
  viet.on('pageerror', (error) => errors.push('vi ' + error.message))
  await viet.goto('https://news.example.invalid/vi')
  const stateOf = () =>
    worker.evaluate(async () => {
      const [tab] = await chrome.tabs.query({ url: 'https://news.example.invalid/vi' })
      return chrome.tabs.sendMessage(tab.id, { readweave: 'state' }).catch(() => ({}))
    })
  await until(async () => /generic failures/.test((await stateOf()).missing || ''), 'failure reported')
  assert.match(await viet.locator('#one').innerText(), /Chào các bác/)
  await viet.screenshot({ path: shots + '/failed.png' })
  const trial = await ctx.newPage()
  trial.on('pageerror', (error) => errors.push('pack ' + error.message))
  trial.setDefaultTimeout(6000)
  await trial.addInitScript(() => {
    globalThis.Translator = { availability: async () => 'available' }
  })
  await trial.goto(root + 'center.html#pack/vi')
  await trial.getByRole('button', { name: '试一下' }).click()
  await trial.getByText('不能用：Other generic failures occurred').waitFor()
  await breakdown(false)
  await trial.getByRole('button', { name: '试一下' }).click()
  await trial.getByText('能用：Tiếng Việt').waitFor()
  await trial.screenshot({ path: shots + '/pack-try.png' })
  await until(async () => (await stateOf()).changed > 1, 'translated after the engine came back')
  assert.equal((await stateOf()).missing, '')
  await trial.close()
  await viet.close()
  await worker.evaluate(() => {
    globalThis.Translator = globalThis.usual
  })
  console.log('PASS a translator that fails is reported, can be tried out, and the page recovers')

  // The reader opens a page in another language as a finished text.
  await page.goto('https://news.example.invalid/ja')
  await until(async () => /Children can borrow/.test(await seen('#two')), 'Japanese again')
  const tabId = await ui.evaluate(
    async () => (await chrome.tabs.query({ url: 'https://news.example.invalid/*' }))[0].id,
  )
  const opened = ctx.waitForEvent('page')
  await ask('operate', { action: 'reader', tabId })
  const reader = await opened
  await reader.getByText('There is a cafe on the second floor').first().waitFor({ timeout: 8000 })
  assert.ok(!/[\u3040-\u30ff]/.test(await reader.locator('article, .paragraphs, main').first().innerText()))
  await reader.close()
  console.log('PASS the reader opens a Japanese page in English')

  // Without the pack, a service the reader has set up and switched on does the same work.
  await install([])
  await worker.evaluate(
    ({ english, chinese }) => {
      const bare = (text) => text.replace(/<[^>]*>/g, '')
      globalThis.posted = []
      globalThis.fetch = ((original) => async (url, options) => {
        if (!String(url).startsWith('https://ai.example.invalid')) return original(url, options)
        const body = JSON.parse(options.body)
        const input = JSON.parse(body.messages.at(-1).content)
        globalThis.posted.push(input)
        const lines = input.text.split('\n').map((line) => {
          const said = english[bare(line).trim()] || 'English words'
          return input.to === 'en' ? said : chinese[bare(said)] || '中文'
        })
        return new Response(JSON.stringify({ choices: [{ message: { content: lines.join('\n') } }] }), {
          headers: { 'content-type': 'application/json' },
        })
      })(globalThis.fetch)
    },
    { english, chinese },
  )
  const provider = {
    id: 'test',
    name: 'Fixture',
    url: 'https://ai.example.invalid/v1',
    key: 'fixture-only',
    model: 'fixture',
    enabled: true,
    temperature: 0,
    timeout: 20,
    maxTokens: 4000,
    tasks: ['rewrite'],
    dialect: 'openai',
  }
  await ask('config', {
    config: { providers: [provider], routes: {}, usage: {}, webdav: { url: '', user: '', password: '' } },
  })
  await page.goto('https://news.example.invalid/ja')
  await until(async () => (await overlay()).includes('下载日语翻译'), 'no sending without consent')
  assert.equal(await worker.evaluate(() => globalThis.posted.length), 0)
  await ask('profile', { patch: { remotePages: true } })
  await page.goto('https://news.example.invalid/ja')
  await until(async () => /Children can borrow/.test(await seen('#two')), 'service')
  assert.equal(await seen('#link'), 'the city library')
  await ask('profile', { patch: { remotePages: false } })
  await ask('config', {
    config: { providers: [], routes: {}, usage: {}, webdav: { url: '', user: '', password: '' } },
  })
  console.log('PASS an AI service translates only after consent')

  // Dictionaries: import, order, choose.
  assert.equal(
    (await ask('lookup', { word: 'borrow', text: '' })).sources[0].id,
    'en',
    'a known word shows English first',
  )
  await ask('profile', { patch: { dictAuto: false } })
  await ui.goto(root + 'center.html#settings/dictionaries')
  await ui.getByText('ECDICT 英汉').waitFor()
  const info = "StarDict's dict ifo file\nversion=2.4.2\nbookname=我的学习词典\nsametypesequence=m\n"
  const body = strToU8('to take something and give it back later 借入')
  const index = Buffer.concat([Buffer.from('borrow\0'), Buffer.from([0, 0, 0, 0, 0, 0, 0, body.length])])
  await ui.setInputFiles('input[type=file]', {
    name: 'mine.zip',
    mimeType: 'application/zip',
    buffer: Buffer.from(zipSync({ 'm.ifo': strToU8(info), 'm.idx': new Uint8Array(index), 'm.dict': body })),
  })
  await ui.locator('strong', { hasText: '我的学习词典' }).waitFor()
  await until(
    async () => (await ask('lookup', { word: 'borrow', text: '' })).sources.length === 3,
    'three sources',
  )
  let sources = (await ask('lookup', { word: 'borrowed', text: '' })).sources
  assert.deepEqual(sources.map(({ name }) => name).slice(0, 2), ['我的学习词典', '英汉'])
  assert.match(sources[0].text, /give it back/)
  await ui.waitForTimeout(400)
  await ui.screenshot({ path: shots + '/dictionaries.png', fullPage: true })
  await ui.getByLabel('我的学习词典往后排').click()
  await until(
    async () => (await ask('lookup', { word: 'borrow', text: '' })).sources[0].id === 'zh',
    'reordered',
  )
  await ui.getByRole('checkbox', { name: /ECDICT 英英/ }).uncheck()
  await until(
    async () => (await ask('lookup', { word: 'borrow', text: '' })).sources.length === 2,
    'switched off',
  )
  await ui.goto(root + 'center.html#home')
  await ui.goto(root + 'center.html#settings/dictionaries')
  await ui.getByLabel('删除我的学习词典').click()
  await ui.getByRole('dialog').getByRole('button', { name: '删除' }).click()
  await until(async () => (await ask('lookup', { word: 'borrow', text: '' })).sources.length === 1, 'removed')
  assert.equal((await ask('lookup', { word: 'zzxqj', text: '' })).sources[0].text, '')
  console.log('PASS dictionaries can be imported, ordered, switched off and removed')
  assert.deepEqual(errors, [])
} finally {
  await ctx.close()
}
