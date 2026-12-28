import { chromium } from 'playwright'
import { cp, mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import assert from 'node:assert/strict'
import { setTimeout as sleep } from 'node:timers/promises'

await mkdir('.cache', { recursive: true })
const folder = await mkdtemp(resolve('.cache/scope-check-'))
await cp('dist/chromium', folder, { recursive: true })
const manifestPath = folder + '/manifest.json'
const manifest = JSON.parse(await readFile(manifestPath, 'utf8'))
assert.equal(manifest.host_permissions, undefined)
manifest.host_permissions = ['https://*.example.invalid/*']
await writeFile(manifestPath, JSON.stringify(manifest))
const context = await chromium.launchPersistentContext('', {
  channel: 'chromium',
  headless: true,
  args: ['--disable-extensions-except=' + folder, '--load-extension=' + folder],
})
try {
  const worker = context.serviceWorkers()[0] || (await context.waitForEvent('serviceworker'))
  await context.route('https://*.example.invalid/**', (route) =>
    route.fulfill({
      contentType: 'text/html; charset=utf-8',
      body: '<title>Reading fixture</title><article><p>The meeting was put off until Friday.</p><p>这家咖啡店周末提供免费续杯。</p><p>Payment verification code 912345</p></article>',
    }),
  )
  const page = context.pages()[0]
  const url = 'https://one.example.invalid/page'
  await page.goto(url)
  const tabId = await worker.evaluate(async () => (await chrome.tabs.query({ active: true }))[0].id)
  const app = await context.newPage()
  await app.goto(worker.url().replace('worker.js', 'center.html#settings/privacy'))
  async function rpc(type, args = {}) {
    return app.evaluate(
      async ({ type, args }) => {
        const result = await chrome.runtime.sendMessage({ type, ...args })
        if (!result?.ok) throw Error(result?.error)
        return result.value
      },
      { type, args },
    )
  }
  const scope = async (value) => rpc('scope', { scope: value, tabId, site: new URL(page.url()).hostname })
  const expectOn = async (target, active) => {
    await sleep(420)
    assert.equal(
      await target.locator('rw-assistant').count(),
      active ? 1 : 0,
      target.url() + ' active=' + active,
    )
  }
  await expectOn(page, false)
  await scope('tab')
  await page.goto('https://two.example.invalid/next')
  await expectOn(page, true)
  const second = await context.newPage()
  await second.goto(url)
  await expectOn(second, false)
  await scope('off')
  await page.goto(url)
  await expectOn(page, false)
  await scope('site')
  await expectOn(second, true)
  await page.reload()
  await expectOn(page, true)
  await second.goto('https://two.example.invalid/other')
  await expectOn(second, false)
  await scope('off')
  await expectOn(page, false)
  await scope('global')
  await expectOn(second, true)
  await rpc('profile', { patch: { excluded: ['two.example.invalid'] } })
  await expectOn(second, false)
  await expectOn(page, true)
  await second.reload()
  await expectOn(second, false)
  await scope('off')
  await page.reload()
  await expectOn(page, false)
  console.log('PASS tab, site, global, manual off, and exclusion across two fixture domains')
  const provider = {
    id: 'one',
    name: 'One',
    model: 'reading',
    url: 'https://one.example.invalid/v1',
    key: 'fixture-only',
    enabled: true,
    tasks: ['rewrite', 'coach', 'explain', 'practice', 'speech'],
    maxTokens: 1000,
    temperature: 0.1,
    timeout: 8,
    dialect: 'openai',
  }
  const backup = { ...provider, id: 'two', name: 'Two', url: 'https://two.example.invalid/v1' }
  const config = {
    providers: [provider, backup],
    routes: { rewrite: 'one' },
    usage: {},
    webdav: {
      url: 'https://storage.example.invalid/backup.json',
      user: 'fixture-user',
      password: 'fixture-password',
    },
  }
  await worker.evaluate(() => {
    globalThis.calls = []
    const original = globalThis.fetch
    globalThis.fetch = async (url, options) => {
      if (String(url).startsWith('chrome-extension:')) return original(url, options)
      const host = new URL(url).hostname
      if (!host.endsWith('.example.invalid')) throw new Error('unexpected endpoint')
      if (globalThis.pauseNext) {
        globalThis.pauseNext(host)
        globalThis.pauseNext = undefined
        globalThis.heldSignal = options.signal
        return new Promise((release) => {
          globalThis.release = release
        })
      }
      if (host === 'storage.example.invalid') {
        if (options.method === 'PUT') {
          globalThis.snapshot = options.body
          return new Response(null, { status: 201 })
        }
        return new Response(globalThis.snapshot)
      }
      const body = JSON.parse(options.body)
      globalThis.calls.push({ host, body })
      if (host === 'one.example.invalid' || globalThis.failBoth) return new Response(null, { status: 503 })
      const task = JSON.parse(body.messages[1].content)
      const content = task.items
        ? JSON.stringify({
            items: task.items.map((item) => ({
              index: item.index,
              text: 'I like reading by the river.',
              reason: '简化为日常表达',
            })),
          })
        : 'Test-only response'
      return Response.json({ choices: [{ message: { content } }], usage: { total_tokens: 23 } })
    }
  })
  await rpc('config', { config })
  const input = [
    '我很喜欢在河边读书，这样能让我感到放松。',
    '合同金额为人民币 20500 元。',
    'This is a quotation.',
    'Contact person@example.org for details.',
  ]
  await rpc('lines', { lines: input, protectedLines: [2] })
  assert.equal(await worker.evaluate(() => calls.length), 0)
  await rpc('profile', { patch: { remotePages: true } })
  const lines = await rpc('lines', { lines: input, protectedLines: [2] })
  assert.equal(lines[0].text, 'I like reading by the river.')
  assert.deepEqual(
    lines.slice(1).map((line) => line.text),
    input.slice(1),
  )
  const calls = await worker.evaluate(() => globalThis.calls)
  assert.deepEqual(
    calls.map((call) => call.host),
    ['one.example.invalid', 'two.example.invalid'],
  )
  const body = JSON.parse(calls[0].body.messages[1].content)
  assert.deepEqual(body.items, [{ index: 0, source: input[0] }])
  assert.ok(!JSON.stringify(body).includes('fixture-only'))
  await rpc('lines', { lines: input, protectedLines: [2] })
  assert.equal(await worker.evaluate(() => calls.length), 2)
  await rpc('coach', { text: 'Please help me with this word.' })
  const snap = await rpc('snapshot', { tabId })
  assert.equal(snap.data.chats.length, 2)
  assert.equal(snap.config.usage.two.tokens, 46)
  await worker.evaluate(() => {
    globalThis.failBoth = true
  })
  const fallback = await rpc('lines', { lines: ['这家咖啡店周末提供免费续杯。'] })
  assert.match(fallback[0].text, /free refills/)
  assert.match(fallback[0].notice, /回退离线/)
  console.log(
    'PASS simulated remote requests: explicit consent, filtering, failure routing, caching, usage, chat and offline fallback',
  )
  await rpc('sync', { mode: 'push' })
  const exported = await worker.evaluate(() => globalThis.snapshot)
  assert.ok(!exported.includes('fixture-only') && !exported.includes('fixture-password'))
  const pulled = await rpc('sync', { mode: 'pull' })
  assert.equal(pulled.profile.remotePages, false)
  assert.equal(pulled.chats.length, 2)
  await rpc('clearChats')
  assert.equal((await rpc('snapshot')).data.chats.length, 0)
  await rpc('restore', { data: pulled })
  assert.equal((await rpc('snapshot')).data.chats.length, 2)
  const card = { word: 'vivid', lemma: 'vivid', meaning: '生动的', kind: '单词' }
  const sensitive = 'private@example.invalid'
  const source = 'The meeting was put off until Friday.'
  await assert.rejects(rpc('correct', { source, replacement: sensitive }), /隐私/)
  await assert.rejects(rpc('card', { action: 'save', entry: { ...card, meaning: sensitive } }), /隐私/)
  await assert.rejects(rpc('card', { action: 'edit', entry: card, meaning: sensitive }), /隐私/)
  const clean = await rpc('snapshot')
  assert.equal(clean.data.cards['w:vivid'], undefined)
  assert.equal(clean.data.corrections['s:' + source], undefined)
  await rpc('correct', { source, replacement: 'The meeting was postponed until Friday.' })
  assert.equal((await rpc('lines', { lines: [source] }))[0].text, 'The meeting was postponed until Friday.')
  console.log(
    'PASS sensitive corrections and glosses rejected before writes; ordinary personal correction preserved',
  )
  async function interrupt(type, args, change, fail = false) {
    const count = await worker.evaluate(() => {
      globalThis.failBoth = false
      globalThis.started = new Promise((resolve) => {
        globalThis.pauseNext = resolve
      })
      return globalThis.calls.length
    })
    const pending = rpc(type, args).then(
      (value) => ({ value }),
      (error) => ({ error }),
    )
    const host = await Promise.race([
      worker.evaluate(() => globalThis.started),
      pending,
      sleep(4000, 'timeout', { ref: false }),
    ])
    assert.equal(
      host,
      type === 'sync' ? 'storage.example.invalid' : 'one.example.invalid',
      `expected a pending ${type} request`,
    )
    await change()
    const aborted = await worker.evaluate((fail) => {
      const response = fail
        ? new Response(null, { status: 503 })
        : Response.json({ choices: [{ message: { content: 'Late reply' } }], usage: { total_tokens: 999 } })
      globalThis.release(response)
      return globalThis.heldSignal?.aborted
    }, fail)
    const result = await pending
    assert.ok(aborted, `${type} signal must be aborted`)
    assert.equal(
      await worker.evaluate(() => globalThis.calls.length),
      count,
      `${type} must not fall back to the next service`,
    )
    if (type === 'lines') assert.match(result.value[0].notice, /离线/)
    else assert.match(result.error?.message, /已停止/)
  }
  await interrupt(
    'coach',
    { text: 'Do not send me twice.' },
    () => rpc('profile', { patch: { privateMode: true } }),
    true,
  )
  await assert.rejects(rpc('sync', { mode: 'push' }), /隐私/)
  await rpc('profile', { patch: { privateMode: false, remotePages: true } })
  await interrupt(
    'lines',
    { lines: ['这是一次页面请求的测试。'] },
    () => rpc('profile', { patch: { remotePages: false } }),
    true,
  )
  await interrupt('speech', { text: 'Test.', audio: 'Zml4dHVyZQ==' }, () => rpc('config', { config }), true)
  await interrupt('coach', { text: 'Discard my chat.' }, () => rpc('clearChats'))
  assert.deepEqual((await rpc('snapshot')).data.chats, [])
  await interrupt('coach', { text: 'Ignore this during restore.' }, () => rpc('restore', { data: pulled }))
  assert.equal((await rpc('snapshot')).data.chats.length, 2)
  const lastSync = (await rpc('snapshot')).lastSync
  await interrupt('sync', { mode: 'push' }, () => rpc('profile', { patch: { privateMode: true } }))
  assert.equal((await rpc('snapshot')).lastSync, lastSync)
  await rpc('profile', { patch: { privateMode: false } })
  await interrupt('coach', { text: 'Ignore this during reset.' }, () => rpc('reset'))
  const after = await rpc('snapshot')
  assert.equal(after.config.providers.length, 0)
  assert.equal(after.data.chats.length, 0)
  assert.equal(after.data.profile.initialized, false)
  assert.deepEqual(after.config.usage, {})
  assert.equal(after.lastSync, undefined)
  console.log(
    'PASS cancellation before fallback, late chat, usage and WebDAV writes on privacy, config, clear, restore and reset',
  )
  console.log('PASS simulated WebDAV PUT/GET, key separation, restore, privacy and reset')
} finally {
  await context.close()
}
