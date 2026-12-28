import { chromium } from 'playwright'
import { resolve } from 'node:path'
import assert from 'node:assert/strict'
import { mkdir, writeFile, readFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { once } from 'node:events'

const base = resolve('dist/chromium')
const channel = process.env.READWEAVE_BROWSER || 'chromium'
const evidence = resolve('.cache', 'proof', channel)
await mkdir(evidence, { recursive: true })
const fixture = `<!DOCTYPE html><html lang="zh-CN"><meta charset="utf-8"><title>After the rain · 城市观察</title>
<style>body{margin:0;background:#faf9f6;color:#1f3432;font:19px/1.9 Georgia,serif}main,header{max-width:790px;margin:0 auto;padding:20px 26px}header{border-bottom:1px solid #ced5cd;font:600 15px system-ui;letter-spacing:.1em;display:flex;justify-content:space-between}header span{font-weight:400;color:#648372}h1{font-size:42px;line-height:1.26;margin:22px 0 18px}p{margin:18px 0}small{font:14px system-ui;color:#73857a}code,form,blockquote,.edit,.account{font:14px system-ui;margin:12px 0}button{font:inherit}</style><header>FIELD NOTES <span>城市观察　/　READING JOURNAL</span></header>
<main><article><small>周末随笔　·　04</small><h1>After the rain, a different city</h1><p id="flight">The flight was delayed by two hours because of fog.</p><p id="coffee">这家咖啡店周末提供免费续杯。</p><p id="cancel">The match was called off owing to adverse weather conditions.</p><p id="target">We need a sustainable solution for our city.</p><p>作者从公共交通谈到空气质量，又把话题带回日常生活。</p><p>On my way home, I walked along the river bank and watched the sunlight fade.</p><p id="formatted">The <a href="#place">independent researcher</a> finally <em>returned home</em> and started a new project.</p><p>不远处，孩子们放下纸船，沿着街道向前跑。我想，也许这就是我最喜欢这座城市的原因。</p><p>For a moment, the whole street looked like a river. The little boats sailed past the café, heading for a corner of the city I had never explored.</p><div id="more"></div><div id="safety" style="margin-top:360px"><code>const value = 'artificial intelligence'</code><form><label>学习英语<input type="password" value="fixture-only"></label></form><div contenteditable="true" class="edit">Keep my original draft intact.</div><blockquote>这家咖啡店周末提供免费续杯。</blockquote><p class="account">验证码 632805，请勿转发给他人。</p><p id="money">Revenue increased by $12,350. The meeting was postponed.</p></div></article></main></html>`
const server = createServer((req, res) => {
  res.setHeader('Content-Type', 'text/html; charset=utf-8')
  res.end(fixture)
})
server.listen(0, '127.0.0.1')
await once(server, 'listening')
const host = `http://127.0.0.1:${server.address().port}`
const ctx = await chromium.launchPersistentContext('', {
  channel,
  headless: true,
  viewport: { width: 1390, height: 950 },
  args: [
    '--enable-unsafe-extension-debugging',
    '--disable-extensions-except=' + base,
    '--load-extension=' + base,
    '--use-fake-device-for-media-stream',
    '--use-fake-ui-for-media-stream',
    '--mute-audio',
  ],
})
const errors = []
const log = []
const pass = (step) => {
  log.push(step)
  console.log('PASS', step)
}
function watch(page) {
  page.on('pageerror', (error) => {
    errors.push(error.message)
    console.log('PAGE ERROR', error.message)
  })
}
ctx.on('page', watch)
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
async function until(fn, note, timeout = 6500) {
  const end = Date.now() + timeout
  while (Date.now() < end) {
    const result = await fn()
    if (result) return result
    await sleep(100)
  }
  throw Error(`Timed out: ${note}`)
}
try {
  const worker = ctx.serviceWorkers()[0] || (await ctx.waitForEvent('serviceworker', { timeout: 12000 }))
  const id = new URL(worker.url()).hostname,
    root = `chrome-extension://${id}/`
  const page = ctx.pages()[0]
  watch(page)
  const browser = await ctx.browser().newBrowserCDPSession()
  const cdp = await ctx.newCDPSession(page)
  const data = () => worker.evaluate(async () => (await chrome.storage.local.get('data')).data)
  const targets = async (type) =>
    (await browser.send('Target.getTargets', { filter: [{ type }] })).targetInfos
  const snap = async (page, name, fullPage = false) => {
    await sleep(230)
    await page.screenshot({ path: `${evidence}/${name}.png`, fullPage })
  }
  await page.goto(host + '/article')
  await sleep(250)
  const serialize = () =>
    page.locator('article').evaluate((article) => {
      const clone = article.cloneNode(true)
      for (const field of clone.querySelectorAll('input[style=""],[contenteditable][style=""]'))
        field.removeAttribute('style')
      return clone.innerHTML
    })
  const source = await serialize()
  assert.equal(await page.locator('rw-assistant').count(), 0)
  assert.deepEqual((await worker.evaluate(() => chrome.permissions.getAll())).origins, [])
  pass('manual by default; no initial hosts')
  const tab = (await targets('tab')).find((item) => item.url === page.url())
  await browser.send('Extensions.triggerAction', { id, targetId: tab.targetId })
  const target = await until(
    async () => (await targets('page')).find((item) => item.url.endsWith('popup.html')),
    'toolbar popup',
  )
  const { sessionId } = await browser.send('Target.attachToTarget', {
    targetId: target.targetId,
    flatten: false,
  })
  let sequence = 1
  const dispatch = async (method, params = {}) => {
    const packet = { id: sequence++, method, params }
    const response = new Promise((resolve, reject) => {
      const listener = (event) => {
        if (event.sessionId !== sessionId) return
        const result = JSON.parse(event.message)
        if (result.id === packet.id) {
          browser.off('Target.receivedMessageFromTarget', listener)
          result.error ? reject(Error(result.error.message)) : resolve(result.result)
        }
      }
      browser.on('Target.receivedMessageFromTarget', listener)
    })
    await browser.send('Target.sendMessageToTarget', { sessionId, message: JSON.stringify(packet) })
    return response
  }
  const popup = async (expression) => {
    const response = await dispatch('Runtime.evaluate', {
      expression,
      returnByValue: true,
      awaitPromise: true,
      userGesture: true,
    })
    if (response.exceptionDetails)
      throw Error(response.exceptionDetails.exception?.description || response.exceptionDetails.text)
    return response.result.value
  }
  await until(() => popup(`document.body.innerText.includes('开启英语阅读')`), 'popup loaded')
  const popupBody = await popup('document.body.innerText')
  assert.match(popupBody, /127\.0\.0\.1/)
  await writeFile(
    `${evidence}/popup.png`,
    Buffer.from(
      (await dispatch('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true })).data,
      'base64',
    ),
  )
  await popup(
    `document.querySelector('.level-picker button:nth-child(4)').click();document.querySelector('.primary.wide').click()`,
  )
  await until(
    async () => (await page.locator('[data-rw-word]').count()) > 0,
    'real activeTab injection',
  ).catch(async (error) => {
    console.log('Popup:', await popup('document.body.innerText'))
    throw error
  })
  await sleep(400)
  const [tabId] = await worker.evaluate(async () =>
    (await chrome.tabs.query({ active: true })).map((tab) => tab.id),
  )
  const action = (name, options = {}) =>
    worker.evaluate(
      async ({ id, name, options }) => chrome.tabs.sendMessage(id, { readweave: name, ...options }),
      { id: tabId, name, options },
    )
  assert.match(await page.locator('#coffee').textContent(), /free refills/)
  assert.equal(
    await page.locator('#cancel').textContent(),
    'The match was called off because of bad weather.',
  )
  assert.equal(await page.locator('#flight [data-rw-word]').textContent(), 'delayed')
  assert.equal(await page.locator('[data-rw-why],[data-rw-word]:not([data-rw-word=""])').count(), 0)
  assert.equal(
    await page
      .locator(
        'code [data-rw-part],form [data-rw-part],.edit [data-rw-part],.account [data-rw-part],header [data-rw-part]',
      )
      .count(),
    0,
  )
  assert.equal(await page.locator('blockquote').textContent(), '这家咖啡店周末提供免费续杯。')
  assert.equal(
    await page.locator('#money').textContent(),
    'Revenue increased by $12,350. The meeting was postponed.',
  )
  assert.equal(await page.locator('#formatted a').getAttribute('href'), '#place')
  pass('real toolbar → i+1, mixed Chinese, simplification and protected regions')
  await popup('window.close();true').catch(() => {})
  await page.bringToFront()
  await snap(page, 'webpage')
  const tree = async () => {
    const full = await cdp.send('DOM.getDocument', { depth: -1, pierce: true })
    const all = []
    function walk(node) {
      all.push(node)
      for (const child of [...(node.children || []), ...(node.shadowRoots || [])]) walk(child)
    }
    walk(full.root)
    const host = all.find((node) => node.localName === 'rw-assistant')
    const root = host?.shadowRoots?.[0]
    const list = []
    function flatten(node) {
      list.push(node)
      for (const child of node.children || []) flatten(child)
    }
    if (root) flatten(root)
    return list
  }
  const overlayText = async () =>
    (await tree())
      .filter((node) => node.nodeType === 3)
      .map((node) => node.nodeValue)
      .filter((value) => !value.includes(':host'))
      .join(' ')
  async function clickOverlay(label) {
    const nodes = await tree()
    const button = nodes.find(
      (node) => node.localName === 'button' && node.children?.some((child) => child.nodeValue === label),
    )
    if (!button) throw Error(`missing ${label}: ${await overlayText()}`)
    const { model } = await cdp.send('DOM.getBoxModel', { backendNodeId: button.backendNodeId })
    const coords = model.content
    await page.mouse.click((coords[0] + coords[4]) / 2, (coords[1] + coords[5]) / 2)
  }
  await page.locator('#coffee [data-rw-word]').hover()
  await until(async () => (await overlayText()).includes('免费续杯'), 'hover source and glossary')
  await snap(page, 'compare')
  const previousProfile = (await data()).profile
  await clickOverlay('改写有误')
  await until(async () => (await data()).quality.wrong === 1, 'quality feedback')
  assert.deepEqual((await data()).profile, previousProfile)
  await clickOverlay('没看懂')
  await until(
    async () => (await data()).profile.languageShare < previousProfile.languageShare,
    'easier input',
  )
  assert.ok((await data()).profile.aid > previousProfile.aid)
  assert.match(await page.locator('#coffee').textContent(), /free refills/)
  pass('quality does not penalize fluency; difficulty adjusts future reading without replacing visible text')
  await page.mouse.move(30, 30)
  await sleep(550)
  await page.locator('#target [data-rw-word]').click()
  await until(async () => (await overlayText()).includes('可持续的'), 'lookup and context')
  await snap(page, 'lookup')
  await clickOverlay('收藏')
  await until(async () => (await data())?.cards['w:sustainable']?.saved, 'saved card')
  await page.keyboard.press('Escape')
  const flight = await page.locator('#flight [data-rw-part]').boundingBox()
  await page.mouse.move(flight.x + 1, flight.y + flight.height / 2)
  await page.mouse.down()
  await page.mouse.move(flight.x + flight.width - 1, flight.y + flight.height / 2, { steps: 18 })
  await page.mouse.up()
  await until(async () => (await overlayText()).includes('选区精读'), 'select sentence')
  await clickOverlay('深入学习')
  await until(
    async () =>
      !!(await worker.evaluate(
        async (id) => (await chrome.storage.session.get('focus:' + id))['focus:' + id]?.selection,
        tabId,
      )),
    'selected sentence reaches side panel',
  )
  await page.keyboard.press('Escape')
  await page.evaluate(() => getSelection().removeAllRanges())
  pass('sentence selection and contextual side-panel handoff')
  await page.evaluate(() => {
    const fresh = document.createElement('p')
    fresh.textContent = '机器学习为科学研究提供支持。'
    fresh.id = 'fresh'
    document.querySelector('#more').append(fresh)
  })
  await until(
    async () => /machine learning|scientific research/i.test(await page.locator('#fresh').textContent()),
    'dynamic paragraph',
  )
  await page
    .locator('#fresh')
    .evaluate((element) => (element.textContent = 'This text changed in the host app.'))
  await sleep(400)
  assert.equal(await page.locator('#fresh').textContent(), 'This text changed in the host app.')
  pass('hover original, click dictionary, save, dynamic additions and host edits')
  await action('capture')
  const firstURL = page.url()
  const app = await ctx.newPage()
  const goto = async (route) => {
    await app.goto(`${root}center.html?tab=${tabId}#${route}`)
    await app.waitForSelector('.content')
    await sleep(200)
  }
  const rpc = (type, args = {}) =>
    app.evaluate(
      async ({ type, args }) => {
        const reply = await chrome.runtime.sendMessage({ type, ...args })
        if (!reply.ok) throw Error(reply.error)
        return reply.value
      },
      { type, args },
    )
  await goto('home')
  await snap(app, 'home', true)
  await app.getByRole('button', { name: '查词典', exact: true }).click()
  await app.getByLabel('查单词或短语').fill('sustainable')
  await app.getByRole('button', { name: '查询', exact: true }).click()
  await until(
    async () => (await data()).cards['w:sustainable'].lookups === 2,
    'dictionary lookup updates evidence only once',
  )
  await app.keyboard.press('Escape')
  await goto('reader')
  await app.getByText('After the rain · 城市观察', { exact: true }).waitFor({ timeout: 5000 })
  await snap(app, 'reader', true)
  assert.ok(
    (await app.locator('.reading-copy').allTextContents()).includes(
      'The independent researcher finally returned home and started a new project.',
    ),
  )
  assert.ok((await app.locator('.reading-copy').allTextContents()).includes('这家咖啡店周末提供免费续杯。'))
  app.once('dialog', (dialog) => dialog.accept())
  await app.getByRole('button', { name: '收藏全文' }).click()
  await until(async () => Object.keys((await data()).articles).length === 1, 'article saved')
  await app.getByPlaceholder('记录一个表达或疑问…').fill('See also: sustainable cities.')
  await until(
    async () =>
      Object.values(Object.values((await data()).articles)[0].notes).includes(
        'See also: sustainable cities.',
      ),
    'article notes persisted',
  )
  await app.reload()
  await app.getByText('After the rain · 城市观察', { exact: true }).waitFor({ timeout: 5000 })
  await app
    .locator('.margin-note')
    .filter({ hasText: 'See also: sustainable cities.' })
    .first()
    .waitFor({ timeout: 4000 })
  await goto('study')
  await app.getByText('sustainable', { exact: true }).first().click()
  await app.getByText('表达详情').waitFor()
  await snap(app, 'detail')
  await goto('review')
  await app.getByRole('button', { name: '显示参考答案' }).click()
  await app.getByRole('button', { name: '记得', exact: true }).click()
  await until(async () => (await data()).cards['w:sustainable'].reviews === 1, 'review registered')
  await app.reload()
  await app.getByText('暂时没有到期内容').waitFor({ timeout: 5000 })
  assert.equal((await data()).cards['w:sustainable'].skills.recall[1], 1)
  pass('immersive capture, save article, word details, spaced review and reload')
  const rangeBeforeCloze = (await data()).profile.lexical
  await goto('review/' + encodeURIComponent('w:sustainable'))
  await app.getByLabel('练习方式').selectOption('blank')
  await app.locator('.reply-field').fill('sustainable')
  await app.getByRole('button', { name: '核对答案' }).click()
  await app.getByRole('button', { name: /答对了.*记录并继续/ }).click()
  await until(async () => (await data()).cards['w:sustainable'].reviews === 2, 'graded cloze')
  const evidenceCount = Object.values((await data()).days).reduce((sum, day) => sum + day.checks, 0)
  assert.equal(evidenceCount, 1)
  assert.ok((await data()).profile.lexical > rangeBeforeCloze)
  await goto('growth')
  await app.getByText('织读怎么为你调整？', { exact: true }).waitFor({ timeout: 4000 })
  pass('only verified answers count toward independent ability and growth feedback')
  await goto('assessment')
  await app.getByRole('button', { name: '开始自适应测试' }).click()
  for (let number = 1; number <= 8; number++) {
    await app.getByText(`阅读理解 · ${number} / 8`, { exact: true }).waitFor()
    await app.locator('.answer-choice').first().click()
  }
  await app.getByText('本次阅读起点建议').waitFor()
  const stats = Object.values((await data()).days)
  assert.equal(
    stats.reduce((sum, day) => sum + day.checks, 0),
    evidenceCount + 8,
  )
  pass('adaptive test stores independent evidence, not self-ratings')
  await goto('settings/data')
  await app.locator('input[type=file]').setInputFiles({
    name: 'test.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from(
      'word,meaning,example\npostpone,推迟,We postpone the trip.\npostpone,重复,\n"call off","取消,暂停",',
    ),
  })
  await app.getByRole('button', { name: '确认合并' }).click()
  await until(async () => !!(await data()).cards['w:postpone'], 'csv imported')
  for (const [name, extension] of [
    ['Excel', 'xlsx'],
    ['完整 JSON', 'json'],
    ['Anki 文本', 'tsv'],
    ['CSV', 'csv'],
  ]) {
    await app.locator('[role=dialog]').waitFor({ state: 'detached', timeout: 4000 })
    const [download] = await Promise.all([
      app.waitForEvent('download', { timeout: 8000 }),
      app.getByRole('button', { name, exact: true }).click({ timeout: 5000 }),
    ])
    const bytes = await readFile(await download.path())
    assert.ok(bytes.length > 20)
    if (extension === 'xlsx' || extension === 'json') {
      await app
        .locator('input[type=file]')
        .setInputFiles({ name: `restore.${extension}`, mimeType: 'application/octet-stream', buffer: bytes })
      await app.locator('[role=dialog]').waitFor({ timeout: 4000 })
      if (extension === 'xlsx') assert.match(await app.locator('[role=dialog]').innerText(), /postpone/)
      await app.keyboard.press('Escape')
    }
  }
  pass('CSV import/dedupe, four downloads, XLSX and backup preview')
  await goto('settings/voice')
  await app.locator('input[role=switch]').first().check()
  await app.getByRole('button', { name: '保存语音偏好' }).click()
  await until(async () => (await data()).profile.voice.lookup, 'voice prefs')
  await goto('listen')
  const speechStatus = await app.evaluate(async () => {
    const voices = speechSynthesis.getVoices().filter((voice) => voice.localService)
    const voice = voices.find((item) => /^en/i.test(item.lang)) || voices.find((item) => /^zh/i.test(item.lang))
    if (!voice) return 'no local voice'
    return new Promise((resolve) => {
      const probe = new SpeechSynthesisUtterance('Test.')
      probe.voice = voice
      probe.lang = voice.lang
      const timer = setTimeout(() => resolve('timeout'), 8000)
      const finish = (result) => {
        clearTimeout(timer)
        resolve(result)
      }
      probe.onend = () => finish('available')
      probe.onerror = (event) => finish(event.error)
      speechSynthesis.speak(probe)
    })
  })
  if (speechStatus === 'available') {
    await app.locator('.reading-field').fill('Read a book.')
    await app.getByRole('button', { name: '开始伴读', exact: true }).click()
    await app.waitForFunction(() => speechSynthesis.speaking, null, { timeout: 4000 })
    await app.locator('.quote').filter({ hasText: 'Read a book.' }).first().waitFor({ timeout: 4500 })
    await app.getByRole('button', { name: '开始伴读', exact: true }).waitFor({ timeout: 8500 })
    pass('system speech began and ended with highlighted text, device muted')
  } else {
    assert.ok(['no local voice', 'synthesis-failed', 'synthesis-unavailable', 'audio-hardware'].includes(speechStatus), speechStatus)
    console.warn(`SKIP system speech: browser voice probe returned ${speechStatus}`)
  }
  await app.getByRole('button', { name: '开始跟读录音' }).click()
  await app.getByText('结束录音').waitFor({ timeout: 5000 })
  await sleep(450)
  await app.getByText('结束录音').click()
  await app.locator('audio').waitFor()
  await app.waitForFunction(() => document.querySelector('audio').readyState > 0, null, { timeout: 5000 })
  pass('voice preferences, simulated microphone capture and playable recording')
  await goto('settings/models')
  await app.getByText('添加服务').click()
  await app.getByPlaceholder('按服务商提供的名称填写').fill('example-model')
  await app.locator('input[type=password]').fill('isolated-test-value')
  await app.locator('input[type=url]').fill('http://localhost:4000')
  await app.locator('input[type=password]').fill('isolated-test-value')
  await app.getByText('授权并保存模型设置').click()
  await app.locator('.toast').filter({ hasText: 'HTTPS' }).waitFor({ timeout: 4000 })
  assert.equal((await rpc('snapshot', { tabId })).config.providers.length, 0)
  await rpc('profile', { patch: { privateMode: true } })
  const before = await data()
  await assert.rejects(
    rpc('card', { action: 'grade', id: 'w:postpone', grade: 3, skill: 'recall' }),
    /隐私模式/,
  )
  await assert.rejects(rpc('explain', { text: 'A test' }), /隐私模式/)
  assert.deepEqual((await data()).cards, before.cards)
  await rpc('profile', { patch: { privateMode: false } })
  await rpc('scope', { tabId, site: '127.0.0.1', scope: 'off' })
  await page.locator('#fresh').evaluate((element) => element.remove())
  assert.equal(await page.locator('rw-assistant').count(), 0)
  assert.equal(await serialize(), source)
  pass('no local model, privacy prevents data/network actions, exact rollback')
  await rpc('scope', { tabId, site: '127.0.0.1', scope: 'page' })
  await until(async () => (await page.locator('[data-rw-word]').count()) > 0, 'reenable')
  await page.evaluate(() => {
    history.pushState({}, '', '/next-article')
    const next = document.createElement('p')
    next.textContent = '这家咖啡店周末提供免费续杯。'
    next.id = 'next-article'
    document.querySelector('article').prepend(next)
  })
  await page.locator('rw-assistant').waitFor({ state: 'detached', timeout: 650 })
  assert.equal(await page.locator('#next-article [data-rw-part]').count(), 0)
  await page.goto(firstURL)
  await rpc('scope', { tabId, site: '127.0.0.1', scope: 'page' })
  await until(async () => (await page.locator('[data-rw-word]').count()) > 0, 'enable again')
  await page.reload()
  await sleep(650)
  assert.equal(await page.locator('rw-assistant').count(), 0)
  assert.equal(page.url(), firstURL)
  pass('manual reactivation, SPA navigation and page-only reload boundaries')
  for (const route of [
    'home',
    'reader/sample',
    'study',
    'review',
    'listen',
    'coach',
    'growth',
    'settings',
    'settings/voice',
    'settings/models',
    'settings/privacy',
    'settings/data',
    'guide',
  ]) {
    await goto(route)
    assert.ok(await app.locator('main').innerText())
    assert.equal(
      await app.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
      true,
      route,
    )
  }
  await app.setViewportSize({ width: 390, height: 844 })
  for (const route of ['home', 'reader/sample', 'study', 'settings', 'growth']) {
    await goto(route)
    assert.equal(
      await app.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
      true,
      route + ' 390px',
    )
  }
  await snap(app, 'mobile', true)
  assert.deepEqual(errors, [])
  pass('13 desktop routes, 5 narrow routes, no page errors')
  await writeFile(
    `${evidence}/checks-${channel}.json`,
    JSON.stringify(
      { browser: ctx.browser().version(), time: new Date().toISOString(), checks: log },
      null,
      2,
    ),
  )
} catch (error) {
  for (const [index, page] of ctx.pages().entries()) {
    console.log(
      page.url(),
      (
        await page
          .locator('body')
          .innerText()
          .catch(() => '')
      ).slice(0, 1200),
    )
    await page.screenshot({ path: `${evidence}/failed-${index}.png` }).catch(() => {})
  }
  throw error
} finally {
  await ctx.close()
  server.close()
}
