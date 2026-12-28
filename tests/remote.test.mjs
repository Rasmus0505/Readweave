import { test } from 'node:test'
import assert from 'node:assert/strict'
import { candidates, invoke, parseJSON, serverOrigin } from '../src/remote.ts'

const provider = {
  name: 'Fixture',
  model: 'model',
  url: 'https://api.example.invalid/v1',
  key: 'test-placeholder',
  temperature: 0.3,
  timeout: 10,
  maxTokens: 450,
  enabled: true,
  tasks: ['rewrite', 'coach'],
  dialect: 'openai',
}
globalThis.chrome = {
  runtime: { getURL: () => 'chrome-extension://test/' },
  permissions: { contains: async () => true },
}
test('local models, URLs with embedded credentials and insecure transport are rejected', () => {
  for (const url of [
    'http://api.example.com',
    'https://localhost:11434/v1',
    'https://127.0.0.1',
    'https://[::1]',
    'https://example.local',
    'https://user:password@example.org/',
    'https://host.example/?key=x',
  ])
    assert.throws(() => serverOrigin(url))
  assert.equal(serverOrigin('https://api.example.com:8443/v1'), 'https://api.example.com/*')
})
test('routing respects task choice and disabled providers', () => {
  const providers = [
    { ...provider, id: 'first' },
    { ...provider, id: 'second' },
    { ...provider, id: 'disabled', enabled: false },
  ]
  const config = { providers, routes: { rewrite: 'second' } }
  assert.deepEqual(
    candidates(config, 'rewrite').map((item) => item.id),
    ['second', 'first'],
  )
  assert.deepEqual(candidates(config, 'speech'), [])
})
test('provider adapters send the selected text using three dialects without cookies or redirects', async () => {
  const answers = [
    { choices: [{ message: { content: 'answer' } }], usage: { total_tokens: 8 } },
    { content: [{ text: 'answer' }], usage: { input_tokens: 4, output_tokens: 4 } },
    { candidates: [{ content: { parts: [{ text: 'answer' }] } }], usageMetadata: { totalTokenCount: 8 } },
  ]
  for (const [position, dialect] of ['openai', 'anthropic', 'gemini'].entries()) {
    globalThis.fetch = async (endpoint, options) => {
      assert.equal(options.credentials, 'omit')
      assert.equal(options.redirect, 'error')
      assert.ok(
        endpoint.endsWith(['/chat/completions', '/messages', '/models/model:generateContent'][position]),
      )
      assert.ok(!endpoint.includes(provider.key))
      assert.ok(!options.body.includes(provider.key))
      assert.match(options.body, /reading question/)
      return Response.json(answers[position])
    }
    assert.deepEqual(await invoke({ ...provider, dialect }, 'explain', { text: 'reading question' }), {
      text: 'answer',
      tokens: 8,
    })
  }
})
test('missing consent, sensitive input and invalid model output fail closed', async () => {
  let called = false
  globalThis.fetch = async () => {
    called = true
    return Response.json({})
  }
  await assert.rejects(invoke(provider, 'coach', { text: 'cancelled' }, undefined, AbortSignal.abort()), {
    name: 'AbortError',
  })
  await assert.rejects(invoke(provider, 'coach', { text: 'Password: secret' }), /隐私/)
  chrome.permissions.contains = async () => false
  await assert.rejects(invoke(provider, 'coach', { text: 'ordinary' }), /授权/)
  assert.equal(called, false)
  assert.deepEqual(parseJSON('```json\n{"items":[]}\n```'), { items: [] })
  assert.throws(() => parseJSON('not JSON'))
})
