// Page quiz grading, mode button, trail → drill on a public-looking host, assessment → welcome.
import { launch, closeWelcome, library } from './launch.mjs'
import assert from 'node:assert/strict'
const { ctx, root, worker } = await launch({
  hosts: ['https://*.example.invalid/*'],
  viewport: { width: 1100, height: 800 },
})
const errors = []
const body = `<!doctype html><meta charset=utf-8><title>城市周末</title><style>body{font:17px/1.8 sans-serif;max-width:720px;margin:40px auto}</style><article><h1>为什么年轻人喜欢安静的周末</h1><p>专家们认为，睡眠和健康的关系非常重要，但是很多人每天只睡五个小时。</p><p>这几年，越来越多的年轻人开始重新安排自己的周末，他们选择去公园散步。</p><p>上海去年新建了三十个小公园，居民走路十分钟就能到达，生活更加方便。</p><p>有些人觉得，周末应该学习一门语言，或者参加社区活动。</p></article>`
try {
  await closeWelcome(ctx)
  await ctx.route('https://*.example.invalid/**', (r) =>
    r.fulfill({ contentType: 'text/html; charset=utf-8', body }),
  )
  const ui = await ctx.newPage()
  ui.setDefaultTimeout(6000)
  ui.on('pageerror', (e) => errors.push(e.message))
  await ui.goto(root + 'center.html#home')
  const ask = async (type, f = {}) => {
    const r = await ui.evaluate((m) => chrome.runtime.sendMessage(m), { type, ...f })
    assert.ok(r.ok, type + ' ' + r.error)
    return r.value
  }
  await ask('profile', { patch: { initialized: true, level: 3 } })
  const entry = await ask('lookup', { word: 'important', text: 'very important' })
  await ask('card', { entry, action: 'save', context: { text: 'Sleep is very important.' } })
  await ask('card', { entry, action: 'pin', pin: 'learn', context: { text: 'Sleep is very important.' } })
  const page = await ctx.newPage()
  page.on('pageerror', (e) => errors.push('page ' + e.message))
  await page.goto('https://read.example.invalid/a')
  const tabId = await ui.evaluate(
    async () => (await chrome.tabs.query({ url: 'https://read.example.invalid/*' }))[0].id,
  )
  await ask('scope', { tabId, site: 'read.example.invalid', scope: 'page' })
  await page.bringToFront()
  await page.waitForSelector('[data-rw-changed]', { state: 'attached' })
  await page.waitForTimeout(800)
  const cdp = await ctx.newCDPSession(page)
  const nodes = async () => {
    const { root: r } = await cdp.send('DOM.getDocument', { depth: -1, pierce: true })
    const f = (n) => (n.localName === 'rw-assistant' ? n : [...(n.children || [])].map(f).find(Boolean))
    const out = []
    const w = (n) => {
      out.push(n)
      for (const c of [...(n.children || []), ...(n.shadowRoots || [])]) w(c)
    }
    const h = f(r)
    if (h) w(h)
    return out
  }
  const say = (n) => (n.nodeType === 3 ? n.nodeValue : (n.children || []).map(say).join(''))
  const press = async (test) => {
    const b = (await nodes()).find(
      (n) => n.localName === 'button' && test(say(n), n.attributes?.join(' ') || ''),
    )
    if (!b) return false
    const { model } = await cdp.send('DOM.getBoxModel', { backendNodeId: b.backendNodeId })
    const c = model.content
    await page.mouse.click((c[0] + c[4]) / 2, (c[1] + c[5]) / 2)
    return true
  }
  const word = page
    .locator('[data-rw-word]')
    .filter({ hasText: /important/ })
    .first()
  const hidden = await word.evaluate((x) => getComputedStyle(x).color)
  await word.hover()
  await page.waitForTimeout(700)
  assert.ok(await press((t) => t.includes('看答案')), 'answer button')
  await page.waitForTimeout(300)
  assert.notEqual(await word.evaluate((x) => getComputedStyle(x).color), hidden, 'answer is visible')
  assert.ok(await press((t) => t.trim() === '记得'), 'grade button')
  await page.waitForTimeout(500)
  assert.equal((await library(worker)).cards['w:important'].reviews, 1)
  console.log('PASS page quiz hides, reveals and grades')
  await page.waitForTimeout(6500)
  const letters = () =>
    page.evaluate(() => (document.querySelector('article').innerText.match(/[a-z]+/gi) || []).length)
  const daily = await letters()
  // At rest the bar only shows the count and the switch.
  const knob = (await nodes()).find((n) => n.attributes?.join(' ').includes('role switch'))
  const { model } = await cdp.send('DOM.getBoxModel', { backendNodeId: knob.backendNodeId })
  await page.mouse.move((model.content[0] + model.content[4]) / 2, (model.content[1] + model.content[5]) / 2)
  await page.waitForTimeout(200)
  assert.ok(await press((t, a) => a.includes('class mode')), 'mode button')
  await page.waitForTimeout(1800)
  const study = await letters()
  assert.equal((await library(worker)).profile.mode, 'study')
  assert.ok(study > daily, `${daily} → ${study}`)
  console.log('PASS mode button on the page: words', daily, '→', study)
  const lib = await library(worker)
  console.log(
    'trail',
    lib.trail.map((t) => t.text + ' ' + t.words),
  )
  assert.ok(lib.trail.length >= 2)
  await ui.bringToFront()
  await ui.goto(root + 'center.html#drill')
  await ui.reload()
  for (let i = 0; i < 12; i++) {
    const c = ui.locator('.answer-choice')
    await c.or(ui.getByText('做完了')).first().waitFor({ timeout: 5000 })
    if (!(await c.count())) break
    await c.first().click()
    await ui.waitForTimeout(250)
    await ui.getByRole('button', { name: /下一题|完成|看结果/ }).click()
    await ui.waitForTimeout(250)
  }
  assert.match(await ui.locator('main').innerText(), /做完了/)
  console.log('PASS drill from sentences read today')
  await ui.goto(root + 'center.html#assessment')
  await ui.getByRole('button', { name: '做八道短题' }).click()
  for (let i = 0; i < 8; i++) {
    await ui.locator('.answer-choice').first().click()
    await ui.waitForTimeout(60)
  }
  await ui.getByText(/^建议从/).waitFor()
  console.log((await ui.locator('main').innerText()).slice(0, 260).replace(/\n+/g, ' / '))
  assert.deepEqual(errors, [])
} finally {
  await ctx.close()
}
