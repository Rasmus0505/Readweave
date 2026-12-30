import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { resolve } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { channel, closeWelcome, launch } from './launch.mjs'

const source = '人工智能、机器学习、深度学习、自然语言处理、全球变暖、气候变化与可再生能源。'
const original = 'The flight was delayed by two hours because of fog.'
const host = 'reading.example.invalid'
const baseline = process.argv.includes('--baseline')
const evidence = resolve('.cache/proof', channel)
await mkdir(evidence, { recursive: true })
const { ctx: browser, worker } = await launch({
  hosts: [`https://${host}/*`],
  viewport: { width: 1000, height: 800 },
})
await closeWelcome(browser)
const page = browser.pages()[0]
const errors = []
page.on('pageerror', (error) => errors.push(error.message))
page.setDefaultTimeout(6500)
try {
  const center = await browser.newPage()
  await center.goto(worker.url().replace('worker.js', 'center.html#settings/reading'))
  await page.route(`https://${host}/**`, (route) =>
    route.fulfill({
      contentType: 'text/html; charset=utf-8',
      body: `<!doctype html><html lang="zh-CN"><title>Reading stability</title>
    <style>body{font:20px/1.6 Arial;margin:30px}article{width:300px}p{margin:0}
    #styled span{position:relative;top:4px;letter-spacing:11px;padding:0 90px;border:8px solid red;display:block}
    #styled span:hover{font-size:40px;transition:all .5s}
    </style><article><p id="live">${source}</p><p id="styled">${original}</p>
    <p id="anchor">${original}</p><p id="editing">${source}</p><div id="dynamic"></div></article>`,
    }),
  )
  await page.goto(`https://${host}/sample`)
  await page.bringToFront()
  const tabId = await worker.evaluate(async () => (await chrome.tabs.query({ active: true }))[0].id)
  const rpc = (type, fields) =>
    center.evaluate(
      async ({ type, fields }) => {
        const response = await chrome.runtime.sendMessage({ type, ...fields })
        if (!response.ok) throw new Error(response.error)
        return response.value
      },
      { type, fields },
    )
  const scope = (scope) => rpc('scope', { tabId, site: host, scope })
  const measure = () => page.locator('#styled').evaluate((element) => element.offsetHeight)
  const before = await measure()
  console.log(channel, browser.browser().version())
  await scope('page')
  await page.waitForSelector('#live [data-rw-changed]')
  await page.waitForSelector('#styled [data-rw-word]')
  const after = await measure()
  const samples = await page.evaluate(async (source) => {
    const paragraph = document.querySelector('#live'),
      anchor = document.querySelector('#anchor')
    const values = []
    let active = true
    function sample() {
      const top = anchor.getBoundingClientRect().top
      if (top !== values.at(-1)) values.push(top)
      if (active) requestAnimationFrame(sample)
    }
    sample()
    for (let count = 0; count < 7; count++) {
      await new Promise((done) => setTimeout(done, 400))
      paragraph.textContent = source
    }
    await new Promise((done) => setTimeout(done, 380))
    active = false
    return values
  }, source)
  console.log(
    'Host resets:',
    samples.length - 1,
    'shifts, top positions:',
    samples.join(' → '),
    'styled height:',
    before,
    '→',
    after,
  )
  if (!baseline) {
    assert.equal(samples.length, 1)
    assert.equal(after, before)
    assert.match(await page.locator('#live').innerText(), /[a-z]/i)
    await page.locator('#styled [data-rw-word]').hover()
    await sleep(560)
    assert.equal(await measure(), before)
    await page.keyboard.press('Escape')
    await page.evaluate(() => {
      const edited = document.querySelector('#editing [data-rw-part]')
      const link = document.createElement('a')
      link.href = '#real'
      link.textContent = 'Host-owned link'
      edited.replaceChildren(link)
      const dynamic = document.querySelector('#dynamic')
      dynamic.innerHTML = '<p id="busy">Waiting…</p><p id="new">机器学习为科学研究提供支持。</p>'
      window.update = setInterval(() => {
        document.querySelector('#busy').textContent = 'Update: ' + Date.now()
      }, 35)
    })
    await page.waitForSelector('#new [data-rw-changed]')
    await page.evaluate(() => clearInterval(window.update))
    assert.equal(await page.locator('#editing a').getAttribute('href'), '#real')
    await scope('off')
    assert.equal(await page.locator('#live').innerText(), source)
    assert.equal(await page.locator('#editing a').innerText(), 'Host-owned link')
    assert.equal(await page.locator('[data-rw-part]').count(), 0)
    console.log('PASS same-source rerenders, style isolation, site-owned DOM and independent live updates')
    await page.reload()
    const geometry = () =>
      page.locator('article').evaluate((article) => {
        const walker = document.createTreeWalker(article, NodeFilter.SHOW_TEXT)
        const result = []
        while (walker.nextNode()) {
          const text = walker.currentNode
          const range = document.createRange()
          range.selectNodeContents(text)
          result.push(
            ...Array.from(range.getClientRects(), (box) => [box.top, box.left, box.width, box.height]),
          )
        }
        return { result, html: article.innerHTML }
      })
    const initial = await geometry()
    const originalToggle = center.getByRole('switch', { name: '只标注，不改动正文' })
    await originalToggle.check()
    await center.reload()
    await originalToggle.waitFor()
    assert.ok(await originalToggle.isChecked())
    await scope('page')
    await page.waitForSelector('rw-assistant')
    const status = () => worker.evaluate((id) => chrome.tabs.sendMessage(id, { readweave: 'state' }), tabId)
    for (let attempt = 0; attempt < 30 && !(await status()).markers; attempt++) await sleep(100)
    assert.ok((await status()).markers >= 2)
    assert.deepEqual(await geometry(), initial)
    // Whichever Chinese word was picked for this level, its English has to show up.
    const point = await page.locator('#live').evaluate((element) => {
      const ranges = [...CSS.highlights.values()].flatMap((highlight) => [...highlight])
      const range = ranges.find((item) => element.contains(item.startContainer))
      const box = range.getBoundingClientRect()
      return { x: box.left + box.width / 2, y: box.top + box.height / 2, text: range.toString() }
    })
    const english = {
      人工智能: /artificial intelligence/,
      机器学习: /machine learning/,
      深度学习: /deep learning/,
      自然语言处理: /natural language processing/,
      全球变暖: /global warming/,
      气候变化: /climate change/,
      可再生能源: /renewable energy/,
    }[point.text]
    assert.ok(english, point.text)
    const cdp = await browser.newCDPSession(page)
    const overlay = async () => {
      const { root } = await cdp.send('DOM.getDocument', { depth: -1, pierce: true })
      const find = (node) =>
        node.localName === 'rw-assistant' ? node.shadowRoots[0] : node.children?.map(find).find(Boolean)
      const text = (node) => (node.nodeType === 3 ? node.nodeValue : node.children?.map(text).join(' ') || '')
      return text(find(root))
    }
    await page.mouse.move(point.x, point.y)
    for (let attempt = 0; attempt < 25 && !english.test(await overlay()); attempt++) await sleep(80)
    assert.match(await overlay(), english)
    await page.mouse.click(point.x, point.y)
    for (let attempt = 0; attempt < 25 && !(await overlay()).includes('已掌握'); attempt++) await sleep(80)
    assert.match(await overlay(), /已掌握/)
    assert.deepEqual(await geometry(), initial)
    await page.screenshot({ path: resolve(evidence, 'original-only.png') })
    await page.keyboard.press('Escape')
    await rpc('profile', { patch: { hoverHints: false } })
    await page.mouse.move(1, 1)
    await page.mouse.move(point.x, point.y)
    await sleep(580)
    assert.doesNotMatch(await overlay(), english)
    await page.mouse.click(point.x, point.y)
    await sleep(200)
    assert.match(await overlay(), english)
    await page.keyboard.press('Escape')
    await rpc('profile', { patch: { hoverHints: true } })
    await rpc('profile', { patch: { originalOnly: false } })
    await page.waitForSelector('#live [data-rw-changed]')
    await rpc('profile', { patch: { originalOnly: true } })
    await page.waitForSelector('#live [data-rw-changed]', { state: 'detached' })
    assert.deepEqual(await geometry(), initial)
    await scope('off')
    assert.equal(await page.evaluate(() => document.adoptedStyleSheets.length), 0)
    console.log(
      'PASS original-only: persisted setting, no DOM or line changes, Chinese hover/click, click-only mode, cleanup',
    )
    await rpc('profile', { patch: { originalOnly: false } })
    await page.evaluate(() => getSelection().selectAllChildren(document.querySelector('#live')))
    await scope('page')
    await sleep(950)
    assert.equal(await page.evaluate(() => getSelection().toString()), source)
    assert.deepEqual(await geometry(), initial)
    await page.evaluate(() => getSelection().removeAllRanges())
    await sleep(350)
    assert.equal(await page.locator('#live').textContent(), source)
    assert.ok((await status()).markers > 0)
    await scope('off')
    console.log(
      'PASS an active text selection survives incoming work and a late rewrite never moves its line',
    )
    await page.evaluate((source) => {
      const article = document.querySelector('article')
      article.innerHTML = `<div id="feed"><p>${source}</p></div><p id="target">${source}</p><div id="stream"></div><p aria-live="polite">${source}</p><p id="mixed"><a>人工智能</a>（Artificial Intelligence）</p><p id="compact" style="white-space:nowrap">${source}</p>`
    }, source)
    await scope('page')
    await page.waitForSelector('#feed [data-rw-changed]')
    const positions = await page.evaluate(async (source) => {
      const feed = document.querySelector('#feed'),
        target = document.querySelector('#target')
      const values = []
      for (let index = 0; index < 5; index++) {
        values.push(target.getBoundingClientRect().top)
        feed.innerHTML = `<p>${source}</p>`
        await new Promise(requestAnimationFrame)
        values.push(target.getBoundingClientRect().top)
        await new Promise((resolve) => setTimeout(resolve, 260))
      }
      return [...new Set(values)]
    }, source)
    assert.equal(positions.length, 1)
    await page.waitForSelector('#feed [data-rw-changed]')
    assert.equal(await page.locator('[aria-live] [data-rw-part]').count(), 0)
    assert.equal(await page.locator('#mixed').textContent(), '人工智能（Artificial Intelligence）')
    assert.equal(await page.locator('#compact').textContent(), source)
    await page.evaluate((source) => {
      const target = document.querySelector('#target')
      target.setAttribute('data-no-rewrite', '')
      target.textContent = source
      let refreshes = 0
      const feed = document.querySelector('#feed p')
      const observer = new MutationObserver(() => {
        if (++refreshes > 15) observer.disconnect()
        if (feed.querySelector('[data-rw-part]')) feed.textContent = source
        window.refreshes = refreshes
      })
      observer.observe(feed, { childList: true })
      feed.textContent = source
    }, source)
    await sleep(900)
    assert.equal(await page.locator('#target').textContent(), source)
    assert.equal(await page.locator('#feed').textContent(), source)
    assert.ok(await page.evaluate(() => window.refreshes <= 5))
    await scope('off')
    console.log(
      'PASS whole-subtree refresh, live region, newly protected text, bounded conflict with a rerender loop',
    )
    await page.evaluate((source) => {
      document.querySelector('article').innerHTML =
        `<p id="split">${source}</p><div id="splitTree"><p>${source}</p></div>
        <div id="partial"><section><p>Fixed heading</p><p>${source}</p></section></div><p id="last">Next paragraph</p>`
    }, source)
    await scope('page')
    await page.waitForSelector('#partial [data-rw-changed]')
    const rerenders = await page.evaluate(async (source) => {
      const split = document.querySelector('#split')
      const tree = document.querySelector('#splitTree')
      const partial = document.querySelector('#partial')
      const last = document.querySelector('#last')
      const positions = { split: [], tree: [], partial: [] }
      const record = (values, current) => {
        if (values.at(-1) !== current) values.push(current)
      }
      let finished = false
      function sample() {
        record(positions.split, split.offsetHeight)
        record(positions.tree, tree.offsetHeight)
        record(positions.partial, last.offsetTop - partial.offsetTop)
        if (!finished) requestAnimationFrame(sample)
      }
      sample()
      for (let tick = 0; tick < 5; tick++) {
        split.replaceChildren()
        split.append(document.createTextNode(source))
        tree.replaceChildren()
        const paragraph = document.createElement('p')
        paragraph.textContent = source
        tree.append(paragraph)
        partial.innerHTML = `<section><p>Fixed heading</p><p>${source.slice(0, -1)}${tick % 2 ? '！' : '？'}</p></section>`
        await new Promise((resolve) => setTimeout(resolve, 400))
      }
      finished = true
      return positions
    }, source)
    console.log(
      'Split removal, split subtree and partially changed subtree heights:',
      JSON.stringify(rerenders),
    )
    assert.equal(rerenders.split.length, 1)
    assert.equal(rerenders.tree.length, 1)
    assert.ok(rerenders.partial.length <= 2)
    assert.equal(await page.locator('#partial p').last().textContent(), source.slice(0, -1) + '？')
    assert.equal(await page.locator('#split [data-rw-changed],#splitTree [data-rw-changed]').count(), 2)
    await scope('off')
    console.log('PASS split mutations keep the translated lines; changing text falls back only once')
    await page.evaluate((source) => {
      const article = document.querySelector('article')
      article.innerHTML = `<textarea id="typed">${source}</textarea><input type="password" value="fixture-only">
        <div id="scroller" style="width:480px;height:320px;overflow:auto;margin-top:100px">
        <p id="clipped" style="width:300px">${source}</p><p id="below">${source}</p>
        <div style="height:1700px"></div></div>`
    }, source)
    await scope('page')
    // The first lines may already have changed by now. From here on the half-hidden one has to stay as it is.
    const clipped = await page.locator('#scroller').evaluate((element) => {
      element.scrollTop = 24
      return document.querySelector('#clipped').textContent
    })
    await page.waitForSelector('#below [data-rw-changed]')
    assert.equal(await page.locator('#typed').inputValue(), source)
    assert.equal(await page.locator('input[type=password]').inputValue(), 'fixture-only')
    await sleep(500)
    assert.equal(await page.locator('#clipped').textContent(), clipped)
    assert.equal(await page.locator('#scroller').evaluate((element) => element.scrollTop), 24)
    await scope('off')
    console.log(
      'PASS nested reader keeps the partially visible line, leaves typed text alone and processes the next paragraph',
    )
    assert.deepEqual(errors, [])
  }
} finally {
  await browser.close()
}
