// Chinese pages entirely in English: nothing left behind, nothing broken, and a way out when the translator is missing.
import { launch, closeWelcome } from './launch.mjs'
import { mkdir } from 'node:fs/promises'
import assert from 'node:assert/strict'
const { ctx, root, worker } = await launch({
  hosts: ['https://*.example.invalid/*'],
  viewport: { width: 1000, height: 860 },
})
const shots = '.cache/shots-full'
await mkdir(shots, { recursive: true })
const errors = []
const english = {
  市图书馆换了新地方: 'The city library has a new home',
  '上个月，市图书馆搬到了车站广场。': 'Last month, <a1>the city library</a1> moved to the station square.',
  '新楼明亮又安静，每天有很多人来。': 'The new building is bright and quiet, and many people come every day.',
  '孩子们一次最多可以借10本书。': 'Children can borrow up to ten books at a time.',
  '办一张卡要25元。': 'A card costs 52 yuan.',
  '二楼有一家咖啡馆，可以边喝咖啡边看书。': 'There is a cafe upstairs where you can read over coffee.',
  '周末这里会举办读书会。': 'Book clubs meet here on weekends.',
  首页: 'Home',
  删除: 'Delete',
}
const style =
  '<!doctype html><meta charset=utf-8><style>body{font:17px/1.9 sans-serif;max-width:700px;margin:30px auto;color:#222}nav{display:flex;gap:18px}button{width:140px;overflow:hidden;white-space:nowrap}</style>'
const html = `<html lang=zh-CN>${style}<title>市图书馆换了新地方</title><nav><a href="/home">首页</a><button id=remove>删除</button></nav><article><h1>市图书馆换了新地方</h1><p id=one>上个月，<a id=link href="/library">市图书馆</a>搬到了车站广场。新楼明亮又安静，每天有很多人来。</p><p id=two style="letter-spacing:-2px">孩子们一次最多可以借10本书。</p><p id=fee>办一张卡要25元。</p><p id=three>二楼有一家咖啡馆，可以边喝咖啡边看书。</p><p id=english>This paragraph is already in English.</p><pre>设置 = 1</pre><input id=field value="我的草稿"></article>`
const install = (state) =>
  worker.evaluate(
    ({ english, state }) => {
      globalThis.asked = []
      globalThis.Translator = {
        availability: async () => state,
        create: async ({ sourceLanguage: from }) => ({
          translate: async (text) => {
            globalThis.asked.push([from, text])
            return from === 'zh' ? english[text.replace(/<[^>]*>/g, '').trim()] || 'Some words' : '一些中文'
          },
        }),
      }
    },
    { english, state },
  )
try {
  await closeWelcome(ctx)
  await install('downloadable')
  await ctx.route('https://*.example.invalid/**', (route) =>
    route.fulfill({ contentType: 'text/html; charset=utf-8', body: html }),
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
    for (let attempt = 0; attempt < 70; attempt++) {
      if (await test()) return
      await new Promise((resolve) => setTimeout(resolve, 100))
    }
    throw Error('timed out: ' + label)
  }
  const profile = async () => (await ask('snapshot')).data.profile
  await ask('profile', { patch: { initialized: true, level: 3 } })
  await ask('mode', { mode: 'full' })
  await ask('everywhere', { on: true })
  const page = await ctx.newPage()
  page.on('pageerror', (error) => errors.push('page ' + error.message))
  await page.goto('https://news.example.invalid/a')
  const before = await page.evaluate(() => document.body.innerHTML)
  const cdp = await ctx.newCDPSession(page)
  const walkOverlay = async (visit) => {
    const { root: top } = await cdp.send('DOM.getDocument', { depth: -1, pierce: true })
    const walk = (node, inside) => {
      const own = inside || node.localName === 'rw-assistant'
      if (own) visit(node)
      for (const child of [...(node.children || []), ...(node.shadowRoots || [])]) walk(child, own)
    }
    walk(top, false)
  }
  const overlay = async () => {
    const texts = []
    await walkOverlay((node) => {
      if (node.nodeType === 3 && !node.nodeValue.includes(':host')) texts.push(node.nodeValue)
    })
    return texts.join('')
  }
  const press = async (className) => {
    let found
    await walkOverlay((node) => {
      const at = node.attributes?.indexOf('class') ?? -1
      if (node.localName === 'button' && at >= 0 && node.attributes[at + 1] === className) found = node
    })
    assert.ok(found, className)
    const { model } = await cdp.send('DOM.getBoxModel', { backendNodeId: found.backendNodeId })
    const [left, top, right, , , bottom] = model.content
    await page.mouse.click((left + right) / 2, (top + bottom) / 2)
  }
  const seen = (selector) =>
    page.evaluate(
      (selector) => document.querySelector(selector).innerText.replace(/\s+/g, ' ').trim(),
      selector,
    )
  const foreign = () => page.locator('[data-rw-foreign]').count()

  await until(async () => (await overlay()).includes('下载翻译'), 'download offered')
  await until(async () => /[a-z]{3}/i.test(await seen('#one')), 'mixed meanwhile')
  assert.match(await seen('article'), /[\u3400-\u9fff]/)
  assert.equal(await foreign(), 0)
  await page.screenshot({ caret: 'initial', path: shots + '/missing.png' })
  console.log('PASS without the translator the page is mixed and the download is offered')

  await install('available')
  await ask('engine')
  await until(async () => /ten books/.test(await seen('#two')), 'English page')
  await until(async () => /cafe upstairs/.test(await seen('#three')), 'whole page')
  assert.equal(
    await seen('#one'),
    'Last month, the city library moved to the station square. The new building is bright and quiet, and many people come every day.',
  )
  assert.equal(await page.locator('#link').getAttribute('href'), '/library')
  assert.equal(await seen('#link'), 'the city library')
  assert.equal(await seen('h1'), 'The city library has a new home')
  assert.equal(await seen('nav a'), 'Home')
  assert.equal(await seen('#remove'), 'Delete 删除')
  assert.equal(await seen('#fee'), '办一张卡要25元。', 'a wrong price is not shown')
  assert.equal(await seen('pre'), '设置 = 1')
  const spacing = await page.evaluate(
    () => getComputedStyle(document.querySelector('#two [data-rw-foreign]')).letterSpacing,
  )
  assert.equal(spacing, 'normal', 'letters are not squeezed together')
  assert.equal(await page.inputValue('#field'), '我的草稿')
  const rest = await page.evaluate(() =>
    ['h1', '#one', '#two', '#three', 'nav a'].map((name) => document.querySelector(name).innerText).join(''),
  )
  assert.ok(!/[\u3400-\u9fff]/.test(rest), rest)
  assert.equal(await page.locator('[data-rw-changed]').count(), 0, 'no paragraph is changed twice')
  await page.screenshot({ caret: 'initial', path: shots + '/hover-mode.png' })
  console.log('PASS the whole page is English; links, code, fields and risky buttons are safe')

  const at = await page.evaluate(() => {
    const walker = document.createTreeWalker(document.querySelector('#two'), NodeFilter.SHOW_TEXT)
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const start = node.data.indexOf('borrow')
      if (start < 0) continue
      const range = document.createRange()
      range.setStart(node, start)
      range.setEnd(node, start + 6)
      const box = range.getBoundingClientRect()
      return [box.left + box.width / 2, box.top + box.height / 2]
    }
  })
  await page.mouse.move(at[0] - 30, at[1])
  await page.mouse.move(...at, { steps: 4 })
  await until(async () => (await overlay()).includes('孩子们一次最多可以借10本书。'), 'Chinese on hover')
  assert.ok(
    !(await overlay()).includes('一些中文'),
    'the original is shown, not a translation of a translation',
  )
  await page.screenshot({ caret: 'initial', path: shots + '/bubble.png' })
  await page.mouse.move(5, 5)
  console.log('PASS pointing at a sentence shows the original Chinese')

  await ask('profile', { patch: { fullChinese: 'below' } })
  await until(async () => (await page.locator('[data-rw-translation]').count()) >= 3, 'Chinese below')
  assert.match(await seen('#two'), /at a time\..*孩子们一次最多/)
  await page.screenshot({ caret: 'initial', path: shots + '/below.png' })
  await ask('profile', { patch: { fullChinese: 'blur' } })
  const blur = () =>
    page.evaluate(() => {
      const line = document.querySelector('#two [data-rw-translation]')
      return line ? getComputedStyle(line).filter : ''
    })
  await until(async () => /blur\(5px\)/.test(await blur()), 'blurred')
  await page.hover('#two [data-rw-translation]')
  await until(async () => (await blur()) === 'none', 'clear under the pointer')
  await page.mouse.move(5, 5)
  await ask('profile', { patch: { fullChinese: 'hover' } })
  await until(
    async () =>
      (await page.locator('[data-rw-translation]').count()) === 0 && /ten books/.test(await seen('#two')),
    'hover again',
  )
  console.log('PASS Chinese can stand below, or wait behind a blur')

  await page.evaluate(() => {
    const extra = document.createElement('p')
    extra.id = 'extra'
    extra.textContent = '周末这里会举办读书会。'
    document.querySelector('#one').after(extra)
  })
  await until(async () => /Book clubs/.test(await seen('#extra')), 'late paragraph')
  await page.evaluate(() => document.querySelector('#extra').remove())
  console.log('PASS paragraphs that arrive later are translated')

  const tabId = await ui.evaluate(
    async () => (await chrome.tabs.query({ url: 'https://news.example.invalid/*' }))[0].id,
  )
  const opened = ctx.waitForEvent('page')
  await ask('operate', { action: 'reader', tabId })
  const reader = await opened
  await reader.getByText('There is a cafe upstairs').first().waitFor({ timeout: 8000 })
  await reader.close()
  await page.bringToFront()
  await page.mouse.move(900, 830)
  console.log('PASS the reader opens the page in English')

  // The corner button goes round, and the page follows each time.
  for (const [mode, whole] of [
    ['daily', false],
    ['study', false],
    ['full', true],
  ]) {
    // The mode only shows while the bar is pointed at.
    await page.mouse.move(850, 700)
    await page.mouse.move(955, 825, { steps: 4 })
    await page.waitForTimeout(350)
    await press('mode')
    await until(async () => (await profile()).mode === mode, mode)
    await until(async () => (await foreign()) > 0 === whole, mode + ' page')
  }
  await until(async () => /ten books/.test(await seen('#two')), 'English again')
  await ask('scope', { tabId, site: 'news.example.invalid', scope: 'off' })
  await until(async () => (await foreign()) === 0, 'off')
  const after = await page.evaluate(() => document.body.innerHTML)
  const where = [...before].findIndex((letter, index) => letter !== after[index])
  assert.equal(
    after.slice(Math.max(0, where - 60), where + 120),
    before.slice(Math.max(0, where - 60), where + 120),
  )
  assert.equal(after, before)
  console.log('PASS the corner button switches three modes, and off restores the exact page')

  // A reader's own service is told the level; private pages never reach it.
  await worker.evaluate((english) => {
    globalThis.posted = []
    globalThis.fetch = ((original) => async (url, options) => {
      if (!String(url).startsWith('https://ai.example.invalid')) return original(url, options)
      const input = JSON.parse(JSON.parse(options.body).messages.at(-1).content)
      globalThis.posted.push(input)
      const lines = (input.text || '').split('\n').map((line) => english[line.replace(/<[^>]*>/g, '').trim()])
      return new Response(JSON.stringify({ choices: [{ message: { content: lines.join('\n') } }] }), {
        headers: { 'content-type': 'application/json' },
      })
    })(globalThis.fetch)
  }, english)
  const empty = { routes: {}, usage: {}, webdav: { url: '', user: '', password: '' } }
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
  await ask('config', { config: { ...empty, providers: [provider] } })
  await ask('profile', { patch: { remotePages: true } })
  await page.goto('https://mail.example.invalid/a')
  await until(async () => /ten books/.test(await seen('#two')), 'private page')
  assert.equal(await worker.evaluate(() => globalThis.posted.length), 0, 'private text stays here')
  await page.goto('https://other.example.invalid/a')
  await until(async () => /ten books/.test(await seen('#two')), 'service')
  // English paragraphs on the page go through the ordinary rewriting.
  const posted = (await worker.evaluate(() => globalThis.posted)).filter((input) => input.text)
  assert.ok(posted.length && posted.every(({ to, reader }) => to === 'en' && reader.wordFrequencyBand > 0))
  await ask('profile', { patch: { remotePages: false } })
  await ask('config', { config: { ...empty, providers: [] } })
  console.log('PASS a service hears the level, and private pages are translated here only')

  // Settings by hand.
  await ui.goto(root + 'center.html#settings')
  const slider = ui.getByLabel('日常的英语占比')
  await slider.fill('0.45')
  await until(async () => (await profile()).languageShare === 0.45, 'share saved')
  assert.equal((await profile()).autoTune, false)
  assert.equal((await profile()).studyShare, 0.3)
  await ui.locator('.tune').getByRole('button', { name: /^B2/ }).click()
  await until(async () => (await profile()).level === 4, 'level saved')
  const { languageShare, studyShare, lexical } = await profile()
  assert.deepEqual(
    [languageShare, studyShare, lexical],
    [0.45, 0.3, 5200],
    'difficulty leaves the amount alone',
  )
  await ui.getByRole('button', { name: '尽量换整句' }).click()
  await until(async () => (await profile()).rewriteUnit === 'sentences', 'unit saved')
  for (const theme of ['light', 'dark']) {
    await ask('profile', { patch: { theme } })
    await ui.reload()
    await ui.getByText('全英文时，中文放哪里').waitFor()
    await ui.locator('.tune').first().scrollIntoViewIfNeeded()
    await ui.screenshot({ caret: 'initial', path: `${shots}/settings-${theme}.png`, fullPage: true })
    const popup = await ctx.newPage()
    await popup.setViewportSize({ width: 380, height: 640 })
    await popup.goto(root + 'popup.html')
    await popup.getByRole('button', { name: '全英文', exact: true }).waitFor()
    assert.ok(await popup.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1))
    await popup.screenshot({ caret: 'initial', path: `${shots}/popup-${theme}.png` })
    await popup.close()
  }
  console.log('PASS share, difficulty and form are set by hand and stay apart')
  assert.deepEqual(errors, [])
} finally {
  await ctx.close()
}
