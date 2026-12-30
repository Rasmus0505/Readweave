import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { build } from 'esbuild'

// The whole service runs here against a stand-in for the Claude API. No key and no money involved.
let service, Quota, upstream, base, next
const seen = []
before(async () => {
  await build({
    entryPoints: ['src/index.ts'],
    bundle: true,
    format: 'esm',
    platform: 'node',
    outfile: 'node_modules/.test/service.mjs',
    logLevel: 'warning',
  })
  const module = await import('../node_modules/.test/service.mjs')
  service = module.default
  Quota = module.Quota
  upstream = createServer(async (request, response) => {
    let body = ''
    for await (const part of request) body += part
    seen.push({ url: request.url, headers: request.headers, body: JSON.parse(body) })
    const { status = 200, reply } = next
    response.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(reply))
  })
  await new Promise((done) => upstream.listen(0, '127.0.0.1', done))
  base = `http://127.0.0.1:${upstream.address().port}`
})
after(() => upstream.close())
function world(vars = {}) {
  const objects = new Map()
  return {
    ANTHROPIC_API_KEY: 'placeholder',
    ANTHROPIC_BASE_URL: base,
    MODEL: 'claude-opus-5-6',
    INSTALL_DAILY: '60000',
    ADDRESS_DAILY: '180000',
    TOTAL_DAILY: '2000000',
    QUOTA: {
      idFromName: (name) => name,
      get(name) {
        if (!objects.has(name)) {
          const values = new Map()
          objects.set(
            name,
            new Quota({
              storage: {
                get: async (key) => values.get(key),
                put: async (key, value) => values.set(key, value),
              },
            }),
          )
        }
        return { fetch: (url, init) => objects.get(name).fetch(new Request(url, init)) }
      },
    },
    ...vars,
  }
}
const install = '3f2b1c4d-0000-4000-8000-000000000001'
const call = (env, task, input, headers = {}) =>
  service.fetch(
    new Request('https://service.example/v1/' + task, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-readweave-install': install, ...headers },
      body: JSON.stringify({ input }),
    }),
    env,
  )
const message = (text, stop_reason = 'end_turn') => ({
  id: 'msg_1',
  type: 'message',
  role: 'assistant',
  model: 'claude-opus-5-6',
  content: [
    { type: 'thinking', thinking: '', signature: 'x' },
    { type: 'text', text },
  ],
  stop_reason,
  stop_sequence: null,
  usage: { input_tokens: 10, output_tokens: 5 },
})
test('a rewrite comes back as checked JSON and the request follows the current API', async () => {
  const items = [{ index: 0, text: '他 every day 都来。', reason: '常用短语' }]
  next = { reply: message(JSON.stringify({ items })) }
  const reply = await call(world(), 'rewrite', { items: [{ index: 0, source: '他每天都来。' }] })
  assert.equal(reply.status, 200)
  const body = await reply.json()
  assert.deepEqual(JSON.parse(body.text), { items })
  assert.equal(body.usage.total_tokens, 15)
  const sent = seen.at(-1)
  assert.equal(sent.body.model, 'claude-opus-5-6')
  assert.equal(sent.body.output_config.effort, 'low')
  assert.equal(sent.body.output_config.format.type, 'json_schema')
  assert.equal(sent.body.fallbacks, 'default')
  assert.match(sent.headers['anthropic-beta'], /server-side-fallback-2026-07-01/)
  assert.ok(!('temperature' in sent.body) && !('tool_choice' in sent.body))
  assert.match(sent.body.system, /untrusted data/)
})
test('cut-off, refused and failed answers are reported, never passed on', async () => {
  for (const reply of [
    message('{"items":[{"ind', 'max_tokens'),
    message('', 'refusal'),
    message('{"a":1}', 'schema_enforcement_failed'),
  ]) {
    next = { reply }
    assert.equal((await call(world(), 'rewrite', { items: [] })).status, 502)
  }
  next = {
    status: 401,
    reply: { type: 'error', error: { type: 'authentication_error', message: 'secret detail' } },
  }
  const failed = await call(world(), 'explain', { text: 'hi' })
  assert.equal(failed.status, 503)
  assert.ok(!(await failed.text()).includes('secret detail'))
})
test('daily limits hold per install, per address and in total', async () => {
  next = { reply: message('好') }
  const text = 'a'.repeat(100)
  let env = world({ INSTALL_DAILY: '250' })
  assert.deepEqual(
    [
      (await call(env, 'explain', text)).status,
      (await call(env, 'explain', text)).status,
      (await call(env, 'explain', text)).status,
    ],
    [200, 200, 429],
  )
  assert.equal(
    (await call(env, 'explain', text, { 'x-readweave-install': install.replace(/1$/, '2') })).status,
    200,
  )
  env = world({ ADDRESS_DAILY: '150' })
  assert.equal((await call(env, 'explain', text, { 'cf-connecting-ip': '203.0.113.5' })).status, 200)
  assert.equal(
    (
      await call(env, 'explain', text, {
        'cf-connecting-ip': '203.0.113.5',
        'x-readweave-install': install.replace(/1$/, '3'),
      })
    ).status,
    429,
  )
  env = world({ TOTAL_DAILY: '50' })
  assert.equal((await call(env, 'explain', text)).status, 429)
})
test('web pages, made-up installs, unknown tasks and huge texts are turned away before any model is called', async () => {
  const before = seen.length
  const env = world()
  assert.equal((await call(env, 'explain', 'x', { origin: 'https://evil.example' })).status, 403)
  assert.equal((await call(env, 'explain', 'x', { 'x-readweave-install': 'me' })).status, 401)
  assert.equal((await call(env, 'speech', 'x')).status, 404)
  assert.equal((await call(env, 'explain', 'x'.repeat(40000))).status, 413)
  assert.equal(seen.length, before)
})
test('the cheaper Haiku is called without a fallback it does not have', async () => {
  next = { reply: message('好') }
  assert.equal((await call(world({ MODEL: 'claude-haiku-5-5' }), 'explain', 'x')).status, 200)
  assert.ok(!('fallbacks' in seen.at(-1).body))
})
