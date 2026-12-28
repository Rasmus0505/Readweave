import { firefox } from 'playwright'
import { spawn } from 'node:child_process'
import { cp, mkdtemp, readFile, writeFile, mkdir } from 'node:fs/promises'
import { createServer } from 'node:http'
import { resolve } from 'node:path'
import { once } from 'node:events'
import { randomUUID } from 'node:crypto'
import assert from 'node:assert/strict'

await mkdir('.cache/proof', { recursive: true })
const profile = await mkdtemp(resolve('.cache/ff-run-'))
const root = resolve('dist/firefox')
const manifest = JSON.parse(await readFile(`${root}/manifest.json`, 'utf8'))
const id = manifest.browser_specific_settings.gecko.id
const uuid = randomUUID()
const fixtureId = 'readweave-fixture@readweave.invalid',
  fixtureUuid = randomUUID()
const overrides = {
  'extensions.webextensions.uuids': JSON.stringify({ [id]: uuid, [fixtureId]: fixtureUuid }),
  'browser.shell.checkDefaultBrowser': false,
  'browser.startup.page': 0,
  'browser.startup.homepage': 'about:blank',
  'datareporting.policy.dataSubmissionEnabled': false,
}
const fixture = createServer((request, response) => {
  response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' })
  response.end(
    '<!doctype html><html lang="zh-CN"><title>Readweave fixture</title><style>article{font:22px/1.6 serif;margin:80px}</style><article><p id="flight">The flight was delayed by two hours because of fog.</p><p id="coffee">这家咖啡店周末提供免费续杯。</p><code>The meeting was postponed.</code></article></html>',
  )
})
await writeFile(
  `${profile}/user.js`,
  Object.entries(overrides)
    .map(([key, value]) => `user_pref(${JSON.stringify(key)}, ${JSON.stringify(value)});`)
    .join('\n'),
)
const processFF = spawn(
  firefox.executablePath(),
  ['-headless', '-no-remote', '-profile', profile, '--remote-debugging-port', '0', 'about:blank'],
  { windowsHide: true },
)
let socket,
  sequence = 1
const sleep = (duration) => new Promise((resolve) => setTimeout(resolve, duration))
async function command(method, params = {}) {
  const id = sequence++
  const result = new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`Firefox timeout: ${method}`)), 12000)
    const receive = (event) => {
      const reply = JSON.parse(event.data)
      if (reply.id !== id) return
      socket.removeEventListener('message', receive)
      clearTimeout(timer)
      if (reply.type === 'error') reject(new Error(reply.message))
      else resolve(reply.result)
    }
    socket.addEventListener('message', receive)
  })
  socket.send(JSON.stringify({ id, method, params }))
  return result
}
try {
  const endpoint = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Firefox startup timeout')), 15000)
    processFF.stdout.on('data', () => {})
    processFF.stderr.on('data', (chunk) => {
      const text = chunk.toString(),
        url = text.match(/WebDriver BiDi listening on (ws:\/\/127\.0\.0\.1:\d+)/)?.[1]
      if (url) {
        clearTimeout(timer)
        resolve(url)
      }
      if (text.includes('moz-extension') || text.includes('Readweave')) console.log(text.slice(0, 350))
    })
  })
  socket = new WebSocket(endpoint + '/session')
  await once(socket, 'open')
  const info = await command('session.new', { capabilities: { alwaysMatch: {} } })
  console.log('Firefox', info.capabilities.browserVersion)
  await sleep(1200)
  const { contexts } = await command('browsingContext.getTree')
  const { context } = contexts[0]
  const extension = await command('webExtension.install', { extensionData: { type: 'path', path: root } })
  assert.equal(extension.extension, id)
  console.log('PASS Firefox temporary installation')
  async function evaluate(expression, target = context) {
    const result = await command('script.evaluate', {
      expression,
      target: { context: target },
      awaitPromise: true,
    })
    if (result.type === 'exception') throw Error(result.exceptionDetails.text)
    return result.result.value
  }
  const origin = `moz-extension://${uuid}`
  await command('browsingContext.navigate', { context, url: origin + '/center.html', wait: 'complete' })
  await sleep(900)
  const title = await evaluate('document.body.innerText')
  if (!title.includes('今天的阅读')) console.log(title.slice(0, 500))
  assert.match(title, /今天的阅读/)
  console.log('PASS Firefox background, extension storage and learning center')
  await evaluate(`document.querySelector('.hero button').click()`)
  await sleep(1000)
  assert.match(await evaluate('document.body.innerText'), /free refills/)
  assert.ok(await evaluate('document.querySelectorAll(".word-mark").length>0'))
  await evaluate('document.querySelector(".word-mark").click()')
  await sleep(500)
  assert.match(await evaluate('document.body.innerText'), /加入复习/)
  await evaluate('document.querySelector(".word-card .primary").click()')
  await sleep(550)
  assert.ok(
    await evaluate(
      'browser.storage.local.get("data").then(result=>Object.values(result.data.cards).some(card=>card.saved))',
    ),
  )
  console.log('PASS Firefox reading, offline lookup and save')
  const capture = await command('browsingContext.captureScreenshot', { context })
  await writeFile('.cache/proof/firefox.png', Buffer.from(capture.data, 'base64'))
  await command('browsingContext.navigate', { context, url: 'about:blank', wait: 'complete' })
  const variant = await mkdtemp(resolve('.cache/ff-fixture-'))
  await cp(root, variant, { recursive: true })
  assert.equal(manifest.host_permissions, undefined)
  manifest.host_permissions = ['http://127.0.0.1/*']
  manifest.commands = {}
  manifest.browser_specific_settings.gecko.id = fixtureId
  await writeFile(`${variant}/manifest.json`, JSON.stringify(manifest))
  const temporary = await command('webExtension.install', { extensionData: { type: 'path', path: variant } })
  assert.equal(temporary.extension, fixtureId)
  const control = context
  await command('browsingContext.navigate', {
    context: control,
    url: `moz-extension://${fixtureUuid}/center.html`,
    wait: 'complete',
  })
  fixture.listen(0, '127.0.0.1')
  await once(fixture, 'listening')
  const url = `http://127.0.0.1:${fixture.address().port}/`
  const tabId = await evaluate(`browser.tabs.create({url:${JSON.stringify(url)}}).then(tab=>tab.id)`, control)
  await sleep(700)
  const target = (await command('browsingContext.getTree')).contexts.find((item) => item.url === url).context
  const web = (expression) => evaluate(expression, target)
  const original = await web('document.querySelector("article").innerHTML')
  assert.ok(tabId, 'Firefox test-only 127.0.0.1 host grant')
  async function scope(value) {
    const result = JSON.parse(
      await evaluate(
        `browser.runtime.sendMessage({type:'scope',site:'127.0.0.1',tabId:${tabId},scope:${JSON.stringify(value)}}).then(JSON.stringify)`,
        control,
      ),
    )
    assert.ok(result.ok, result.error)
  }
  async function until(predicate, label) {
    for (let attempt = 0; attempt < 40; attempt++) {
      if (await predicate()) return
      await sleep(125)
    }
    throw Error(`Firefox timeout: ${label}`)
  }
  await scope('page')
  await until(
    () =>
      web(
        `!!document.querySelector('#flight [data-rw-word]')&&document.querySelector('#coffee').textContent.includes('free refills')`,
      ),
    'webpage injection',
  )
  assert.equal(await web(`document.querySelector('code').innerHTML`), 'The meeting was postponed.')
  const point = JSON.parse(
    await web(
      `(()=>{const mark=document.querySelector('#flight [data-rw-word]'),box=mark.getBoundingClientRect();return JSON.stringify({x:Math.round(box.x+box.width/2),y:Math.round(box.y+box.height/2),word:mark.textContent})})()`,
    ),
  )
  assert.equal(point.word, 'delayed')
  const pointer = (actions) =>
    command('input.performActions', {
      context: target,
      actions: [{ type: 'pointer', id: 'mouse', parameters: { pointerType: 'mouse' }, actions }],
    })
  await pointer([{ type: 'pointerMove', x: point.x, y: point.y, duration: 90 }])
  const overlay = (action) =>
    evaluate(
      `browser.scripting.executeScript({target:{tabId:${tabId}},func:()=>{const host=document.querySelector('rw-assistant');const root=browser.dom?.openOrClosedShadowRoot?.(host)||host?.openOrClosedShadowRoot;return ${action}}}).then(items=>items[0].result)`,
      control,
    )
  await until(() => overlay(`root?.querySelector('.gloss')?.textContent.includes('延误')`), 'hover lookup')
  await pointer([
    { type: 'pointerDown', button: 0 },
    { type: 'pointerUp', button: 0 },
  ])
  await until(
    () =>
      evaluate(
        `browser.storage.local.get('data').then(({data})=>!!data?.cards['w:delay|交通延误']?.lookups)`,
        control,
      ),
    'lookup history',
  )
  await overlay(
    `Array.from(root.querySelectorAll('button')).find(button=>button.textContent.trim()==='收藏').click()`,
  )
  await until(
    () =>
      evaluate(
        `browser.storage.local.get('data').then(({data})=>!!data?.cards['w:delay|交通延误']?.saved)`,
        control,
      ),
    'webpage save',
  )
  const webpage = await command('browsingContext.captureScreenshot', { context: target })
  await writeFile('.cache/proof/firefox-webpage.png', Buffer.from(webpage.data, 'base64'))
  await scope('off')
  assert.equal(await web('document.querySelector("article").innerHTML'), original)
  assert.equal(await web('document.querySelectorAll("rw-assistant").length'), 0)
  console.log(
    'PASS Firefox loopback-only test variant: webpage, rewrite, hover, click, save and original DOM restoration',
  )
  await command('webExtension.uninstall', { extension: fixtureId })
  await command('webExtension.uninstall', { extension: id })
  await command('session.end')
} finally {
  fixture.close()
  socket?.close()
  processFF.kill()
}
