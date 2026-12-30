// The switch, visible changes, side by side, writing help, subtitles, and PDF and EPUB import.
import { launch, closeWelcome } from './launch.mjs'
import { strToU8, zipSync } from 'fflate'
import assert from 'node:assert/strict'
const { ctx, root, worker } = await launch({
  hosts: ['https://*.example.invalid/*'],
  viewport: { width: 1100, height: 820 },
})
const errors = []
const head =
  '<!doctype html><meta charset=utf-8><style>body{font:17px/1.8 sans-serif;max-width:720px;margin:40px auto}</style>'
const chinese = `${head}<title>城市周末</title><nav><button>搜索</button></nav><article><h1>为什么年轻人喜欢安静的周末</h1><p id=one>专家们认为，睡眠和健康的关系非常重要，但是很多人每天只睡五个小时。</p><p>上海去年新建了三十个小公园，居民走路十分钟就能到达，生活更加方便。</p><div style="height:1500px"></div><p id=low>这家咖啡店周末提供免费续杯。</p></article><textarea id=draft style="width:600px;height:70px"></textarea><div id=rich contenteditable style="width:600px;min-height:40px">这家咖啡店周末提供免费续杯。</div><input id=secret type=password value=fixture-only>`
const english = `${head}<html lang=en><title>Library</title><article><h1>Why quiet weekends matter</h1><p id=one>Experts say that sleep has a strong link with health, but many people sleep only five hours a night.</p><p style="height:28px;overflow:hidden">The city built thirty small parks last year for everyone.</p></article><video id=film muted style="width:640px;height:300px"></video>`
try {
  await closeWelcome(ctx)
  // The browser's translation model is a large download, so this stands in for it.
  await worker.evaluate(() => {
    globalThis.Translator = {
      availability: async () => 'available',
      create: async ({ targetLanguage }) => ({
        translate: async (text) =>
          targetLanguage === 'en'
            ? `English for ${text.length} characters`
            : `共 ${text.length} 个字母的中文`,
      }),
    }
  })
  await ctx.route('https://*.example.invalid/**', (route) =>
    route.fulfill({
      contentType: 'text/html; charset=utf-8',
      body: route.request().url().includes('/en') ? english : chinese,
    }),
  )
  const ui = await ctx.newPage()
  ui.on('pageerror', (error) => errors.push(error.message))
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
  await ask('profile', { patch: { initialized: true, level: 3, rewriteUnit: 'words' } })
  await ask('everywhere', { on: true })
  const page = await ctx.newPage()
  page.on('pageerror', (error) => errors.push('page ' + error.message))
  await page.goto('https://read.example.invalid/a')
  const original = '为什么年轻人喜欢安静的周末'
  const tabId = await ui.evaluate(
    async () => (await chrome.tabs.query({ url: 'https://read.example.invalid/*' }))[0].id,
  )
  const site = 'read.example.invalid'
  const info = async () => (await ask('snapshot', { tabId })).info
  const badge = () => ui.evaluate((id) => chrome.action.getBadgeText({ tabId: id }), tabId)
  const cdp = await ctx.newCDPSession(page)
  const nodes = async () => {
    const { root: top } = await cdp.send('DOM.getDocument', { depth: -1, pierce: true })
    const find = (node) =>
      node.localName === 'rw-assistant' ? node : (node.children || []).map(find).find(Boolean)
    const list = []
    const walk = (node) => {
      list.push(node)
      for (const child of [...(node.children || []), ...(node.shadowRoots || [])]) walk(child)
    }
    const host = find(top)
    if (host) walk(host)
    return list
  }
  const say = (node) => (node.nodeType === 3 ? node.nodeValue : (node.children || []).map(say).join(''))
  const overlay = async () =>
    (await nodes())
      .filter((node) => node.nodeType === 3 && !node.nodeValue.includes(':host'))
      .map((node) => node.nodeValue)
      .join(' ')
  const press = async (test) => {
    const button = (await nodes()).find(
      (node) => node.localName === 'button' && test(say(node), (node.attributes || []).join(' ')),
    )
    assert.ok(button, 'button in ' + (await overlay()))
    const { model } = await cdp.send('DOM.getBoxModel', { backendNodeId: button.backendNodeId })
    const [left, top, , , right, bottom] = model.content
    await page.mouse.click((left + right) / 2, (top + bottom) / 2)
  }
  const flip = () => press((text, attributes) => attributes.includes('role switch'))

  // Every rewritten stretch is painted, and the count is the number of painted stretches.
  await until(async () => (await info()).changed > 2, 'changes counted')
  const painted = () =>
    page.evaluate(() => {
      const names = [...CSS.highlights.keys()].filter((name) => /-(light|dark)$/.test(name))
      return names.flatMap((name) => [...CSS.highlights.get(name)].map((range) => range.toString().trim()))
    })
  let spots = await painted()
  // A word worth learning keeps its own line, so the paint goes around it.
  assert.ok(spots.length >= (await info()).changed - (await page.locator('[data-rw-word]').count()))
  assert.ok(spots.includes('Search'), spots.join('|'))
  assert.ok(
    spots.every((text) => /^[a-z0-9]/i.test(text) && !/[\u3400-\u9fff]/.test(text)),
    spots.join('|'),
  )
  assert.match(await overlay(), /改了\s+\d+\s+处/)
  await until(async () => (await badge()) === String((await info()).changed), 'badge count')
  await press((text) => text.includes('改了'))
  await ask('profile', { patch: { changeStyle: 'off' } })
  assert.equal((await painted()).length, spots.length)
  await ask('profile', { patch: { changeStyle: 'tint' } })
  console.log('PASS each change is painted, counted on the page and on the icon:', spots.length)

  await flip()
  await until(async () => (await info()).resting, 'switched off')
  assert.equal(await page.locator('h1').textContent(), original)
  assert.equal(await page.locator('[data-rw-part]').count(), 0)
  assert.equal(await badge(), '关')
  await ask('mode', { mode: 'study' })
  await ask('profile', { patch: { hoverHints: false } })
  await page.waitForTimeout(400)
  assert.ok((await info()).resting, 'a page switched off by hand stays off when settings change')
  await flip()
  await until(async () => (await info()).changed > 2, 'switched on again')
  await flip()
  await until(async () => (await overlay()).includes('以后都关'), 'offer for the site')
  await press((text) => text.includes('以后都关'))
  await until(async () => (await ask('snapshot', { tabId })).controls.muted.includes(site), 'site off')
  assert.equal((await ask('snapshot', { tabId })).controls.global, true, 'other sites stay on')
  await page.reload()
  await until(async () => (await overlay()).includes('这个网站已关'), 'switch on a site that is off')
  assert.equal(await page.locator('h1').textContent(), original)
  await flip()
  await until(async () => (await info()).changed > 2, 'site on again')
  assert.deepEqual((await ask('snapshot', { tabId })).controls.muted, [])
  await ask('profile', { patch: { dockOn: false } })
  await until(
    async () => !(await nodes()).some((node) => (node.attributes || []).includes('switch')),
    'bar hidden',
  )
  await ask('profile', { patch: { dockOn: true } })
  console.log('PASS page switch, site switch, reload, and hiding the bar')

  await page.locator('#draft').fill('这家咖啡店周末提供免费续杯。')
  await page.locator('#draft').focus()
  await until(async () => (await overlay()).includes('译成英语'), 'writing button')
  assert.equal(await page.locator('#draft').inputValue(), '这家咖啡店周末提供免费续杯。')
  await press((text) => text.includes('译成英语'))
  await until(async () => (await overlay()).includes('English for 14'), 'draft translated')
  await press((text) => text === '替换')
  assert.equal(await page.locator('#draft').inputValue(), 'English for 14 characters')
  await page.keyboard.press('Control+z')
  assert.equal(await page.locator('#draft').inputValue(), '这家咖啡店周末提供免费续杯。')
  await page.locator('#rich').focus()
  await page.keyboard.press('Alt+Shift+KeyW')
  await until(async () => (await overlay()).includes('English for 14'), 'rich text translated')
  await press((text) => text === '替换')
  assert.equal(await page.locator('#rich').textContent(), 'English for 14 characters')
  await page.locator('#secret').focus()
  await page.waitForTimeout(350)
  assert.doesNotMatch(await overlay(), /译成英语/)
  console.log('PASS writing help reads a box only when asked, replaces, undoes, and skips passwords')

  await page.evaluate(() => scrollTo(0, 0))
  await ask('operate', { tabId, action: 'pair' })
  await until(async () => (await page.locator('[data-rw-translation]').count()) >= 3, 'side by side')
  assert.equal(await page.locator('[data-rw-part]').count(), 0)
  assert.match(await page.locator('#one').textContent(), /小时。English for \d+ characters$/)
  assert.equal(await page.locator('nav [data-rw-translation],#draft [data-rw-translation]').count(), 0)
  await ask('operate', { tabId, action: 'pair' })
  await until(async () => (await info()).changed > 2, 'mixed text again')
  assert.equal(await page.locator('[data-rw-translation]').count(), 0)
  await page.goto('https://read.example.invalid/en')
  await until(async () => (await info()).active, 'English page')
  await ask('operate', { tabId, action: 'pair' })
  await until(async () => (await page.locator('[data-rw-translation]').count()) >= 2, 'Chinese under English')
  await page.waitForTimeout(400)
  assert.equal(
    await page.locator('[data-rw-translation]').count(),
    2,
    'a box with a fixed height is left alone',
  )
  await page.locator('#one').click({ clickCount: 3, position: { x: 60, y: 12 } })
  await until(
    async () => (await overlay()).includes('复制译文') || /本机翻译/.test(await overlay()),
    'selection',
  )
  await page.keyboard.press('Escape')
  console.log('PASS side by side in both directions and translation of a selected sentence')

  await page.evaluate(() => {
    const film = document.querySelector('#film')
    const track = film.addTextTrack('subtitles', 'en', 'en')
    track.mode = 'showing'
    track.addCue(new VTTCue(0, 20, 'Welcome to the city library.'))
    const canvas = document.createElement('canvas')
    canvas.getContext('2d').fillRect(0, 0, 300, 150)
    film.srcObject = canvas.captureStream(5)
    return film.play()
  })
  await until(async () => (await overlay()).includes('共 28 个字母的中文'), 'second subtitle')
  await ask('profile', { patch: { subtitles: false } })
  await until(async () => !(await overlay()).includes('共 28 个字母的中文'), 'subtitle switch')
  console.log('PASS second subtitle on a playing video')

  const print = await ctx.newPage()
  await print.setContent(
    `<meta charset=utf-8><style>p{width:420px;font:16px/1.6 sans-serif}</style><p>The city built thirty small parks last year, and most residents can now walk to one of them in about ten minutes.</p><p>专家们认为，睡眠和健康的关系非常重要，但是很多人每天只睡五个小时，周末也很少休息。</p>`,
  )
  const pdf = await print.pdf()
  await print.close()
  const epub = zipSync({
    'META-INF/container.xml': strToU8(
      '<container xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OPS/book.opf"/></rootfiles></container>',
    ),
    'OPS/book.opf': strToU8(
      '<package xmlns="http://www.idpf.org/2007/opf" xmlns:dc="http://purl.org/dc/elements/1.1/"><metadata><dc:title>Two Rivers</dc:title></metadata><manifest><item id="b" href="text/two.xhtml"/><item id="a" href="text/one.xhtml"/></manifest><spine><itemref idref="a"/><itemref idref="b"/></spine></package>',
    ),
    'OPS/text/one.xhtml': strToU8(
      '<html><body><h1>One</h1><p>The first river runs <i>north</i>.</p><script>bad()</script></body></html>',
    ),
    'OPS/text/two.xhtml': strToU8('<html><body><p>The second river runs south.</p></body></html>'),
  })
  await ui.bringToFront()
  const load = async (name, buffer) => {
    await ui.goto(root + 'center.html#reader/shelf')
    await ui.goto(root + 'center.html#reader/paste')
    await ui.locator('input[type=file]').setInputFiles({ name, mimeType: 'application/octet-stream', buffer })
    await until(async () => (await ui.locator('textarea[name=passage]').inputValue()).length > 10, name)
    return {
      text: await ui.locator('textarea[name=passage]').inputValue(),
      title: await ui.locator('input[name=title]').inputValue(),
    }
  }
  const read = await load('parks.pdf', Buffer.from(pdf))
  assert.equal(
    read.text,
    'The city built thirty small parks last year, and most residents can now walk to one of them in about ten minutes.\n专家们认为，睡眠和健康的关系非常重要，但是很多人每天只睡五个小时，周末也很少休息。',
  )
  await ui
    .getByRole('button', { name: '取消' })
    .or(ui.getByRole('button', { name: '关闭' }))
    .first()
    .click()
  const book = await load('rivers.epub', Buffer.from(epub))
  assert.deepEqual(book, {
    title: 'Two Rivers',
    text: 'One\nThe first river runs north.\nThe second river runs south.',
  })
  console.log('PASS PDF and EPUB open as clean paragraphs')
  assert.deepEqual(errors, [])
} finally {
  await ctx.close()
}
