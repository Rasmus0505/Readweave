import assert from 'node:assert/strict'
import { setTimeout as sleep } from 'node:timers/promises'
import { launch, library } from './launch.mjs'

const {
  ctx,
  browser,
  id,
  root,
  path,
  worker: first,
} = await launch({
  hosts: ['https://*.example.invalid/*'],
})
let worker = first
const errors = []
async function until(check, note, timeout = 6000) {
  const end = Date.now() + timeout
  while (Date.now() < end) {
    const value = await check()
    if (value) return value
    await sleep(80)
  }
  throw Error('Timed out: ' + note)
}
try {
  // First run
  const welcome = await until(
    () => ctx.pages().find((page) => page.url().endsWith('#welcome')),
    'a new install opens the welcome page',
  )
  welcome.setDefaultTimeout(5000)
  await welcome.locator('.level-picker button').nth(4).click()
  await welcome.getByRole('button', { name: '继续' }).click()
  await welcome.getByRole('button', { name: '雅思', exact: true }).click()
  await welcome.getByRole('button', { name: '继续' }).click()
  await welcome.getByRole('button', { name: '先不允许，每次手动开' }).click()
  await welcome.locator('.word-mark').first().click()
  await welcome.getByRole('button', { name: '加入复习' }).click()
  await until(async () => {
    const data = await library(worker)
    return (
      data.profile?.level === 4 &&
      data.profile.goals.includes('雅思') &&
      Object.values(data.cards).some((card) => card.saved)
    )
  }, 'welcome choices are stored')
  console.log('PASS first run: level, goals, first saved expression')

  // Upgrade from 0.2.0, where everything sat in one key
  const now = Date.now()
  await worker.evaluate(async (now) => {
    const { data } = await chrome.storage.local.get('data')
    const card = (word, due) => ({
      id: 'w:' + word,
      word,
      meaning: word + ' 的意思',
      kind: '单词',
      sense: '',
      phonetic: '',
      tag: '',
      created: now - 9e8,
      updated: now,
      last: now - 4e8,
      due,
      interval: 4,
      ease: 2.3,
      streak: 1,
      reviews: 2,
      misses: 0,
      lookups: 1,
      saved: true,
      note: '',
      skills: { recall: [1, 2] },
      examples: [],
      text: `This is ${word}.`,
      site: 'example.com',
    })
    const { theme, markStyle, dock, reader, recallGoal, ...profile } = data.profile
    await chrome.storage.local.clear()
    await chrome.storage.local.set({
      data: {
        ...data,
        profile,
        chats: [],
        cards: { 'w:adverse': card('adverse', now - 2000), 'w:curb': card('curb', now - 1000) },
        days: {
          '2026-12-01': {
            words: 80,
            english: 40,
            seconds: 60,
            lookups: 1,
            reviews: 2,
            right: 1,
            checks: 0,
            passed: 0,
            assisted: 0,
            domains: {},
          },
        },
        articles: {
          'a:old': {
            id: 'a:old',
            title: 'Old article',
            site: 'example.com',
            paragraphs: ['Kept.'],
            position: 0,
            notes: { 0: 'my note' },
            savedAt: now,
          },
        },
      },
    })
  }, now)
  await browser.send('Extensions.loadUnpacked', { path })
  worker = await until(
    () => ctx.serviceWorkers().find((item) => item !== first && item.url().includes(id)),
    'restart',
  )
  const page = await ctx.newPage()
  page.setDefaultTimeout(5000)
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto(root + 'center.html#home')
  await page.getByText('有 2 个表达等你回想').waitFor()
  const keys = await worker.evaluate(async () => Object.keys(await chrome.storage.local.get(null)))
  assert.ok(keys.includes('article:a:old') && keys.some((key) => key.startsWith('cards:')))
  const moved = await library(worker)
  assert.equal(moved.articles['a:old'].notes[0], 'my note')
  assert.equal(moved.days['2026-12-01'].english, 40)
  assert.equal(await page.evaluate(async () => (await chrome.action.getBadgeText({})) !== undefined), true)
  console.log('PASS 0.2.0 library is moved to the new storage with cards, notes and history')

  // Command palette
  await page.keyboard.press('Control+k')
  await page.keyboard.type('adver')
  await page.getByRole('dialog').getByText('adverse', { exact: true }).waitFor()
  await page.keyboard.press('Enter')
  await page.getByRole('dialog', { name: '表达详情' }).waitFor()
  await page.keyboard.press('Escape')
  console.log('PASS command palette finds a saved expression by keyboard')

  // Keyboard review, undo
  await page.goto(root + 'center.html#review')
  await page.getByLabel('练习方式').selectOption('recall')
  const before = (await library(worker)).cards
  await page.keyboard.press(' ')
  await page.getByRole('button', { name: '忘记了' }).waitFor()
  await page.keyboard.press('1')
  await until(async () => (await library(worker)).cards['w:adverse'].reviews === 3, 'graded by key')
  await page.getByRole('button', { name: '撤销上一个' }).waitFor()
  await page.keyboard.press('z')
  await until(async () => (await library(worker)).cards['w:adverse'].reviews === 2, 'undone')
  assert.deepEqual((await library(worker)).cards['w:adverse'], before['w:adverse'])
  console.log('PASS keyboard review and exact undo')

  // Restore, then take the previous library back
  const rpc = (type, fields = {}) =>
    page.evaluate(
      async ([type, fields]) => {
        const reply = await chrome.runtime.sendMessage({ type, ...fields })
        if (!reply.ok) throw Error(reply.error)
        return reply.value
      },
      [type, fields],
    )
  const other = await library(worker)
  other.cards = { 'w:only': { ...other.cards['w:curb'], id: 'w:only', word: 'only' } }
  await rpc('restore', { data: other })
  assert.deepEqual(Object.keys((await library(worker)).cards), ['w:only'])
  await page.goto(root + 'center.html#settings/data')
  await page.getByRole('button', { name: '换回恢复前的记录' }).click()
  await page.getByRole('button', { name: '换回来' }).click()
  await until(async () => (await library(worker)).cards['w:adverse'], 'previous library is back')
  console.log('PASS a wrong backup can be taken back')

  // Streaming answer against a simulated service
  const provider = {
    id: 'one',
    name: 'One',
    model: 'reading',
    url: 'https://one.example.invalid/v1',
    key: 'fixture-only',
    enabled: true,
    tasks: ['coach', 'explain'],
    maxTokens: 1000,
    temperature: 0.1,
    timeout: 8,
    dialect: 'openai',
  }
  await worker.evaluate(() => {
    const original = globalThis.fetch
    globalThis.fetch = async (url, options) => {
      if (String(url).startsWith('chrome-extension:')) return original(url, options)
      const piece = (content) =>
        new TextEncoder().encode(`data: ${JSON.stringify({ choices: [{ delta: { content } }] })}\n\n`)
      return new Response(
        new ReadableStream({
          async start(controller) {
            controller.enqueue(piece('First half, '))
            await new Promise((resolve) => (globalThis.finish = resolve))
            controller.enqueue(piece('second half.'))
            controller.close()
          },
        }),
        { headers: { 'content-type': 'text/event-stream' } },
      )
    }
  })
  await rpc('config', {
    config: { providers: [provider], routes: {}, usage: {}, webdav: { url: '', user: '', password: '' } },
  })
  await page.goto(root + 'center.html#coach')
  await page.getByLabel('问老师').fill('What does curb mean?')
  await page.keyboard.press('Control+Enter')
  await page.getByText('First half,').waitFor()
  assert.equal((await library(worker)).chats.length, 0)
  await worker.evaluate(() => globalThis.finish())
  await page.getByText('First half, second half.').waitFor()
  await until(async () => (await library(worker)).chats.length === 2, 'finished chat is stored')
  console.log('PASS answers appear while they arrive and are stored once complete')

  // Theme and mark style reach every page and survive a reload
  await page.goto(root + 'center.html#settings/look')
  await page.getByRole('button', { name: '深色' }).click()
  await page.getByRole('button', { name: /点线/ }).click()
  await until(async () => (await library(worker)).profile.markStyle === 'dot', 'mark style stored')
  await page.reload()
  assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), 'dark')
  // An unsaved article survives a reload
  await page.goto(root + 'center.html#reader/paste')
  await page.locator('[name=passage]').fill('Reading by the river is quiet.\nThe second paragraph stays.')
  await page.getByRole('button', { name: '开始阅读' }).click()
  await page.getByText('The second paragraph stays.').waitFor()
  await page.reload()
  await page.getByText('The second paragraph stays.').waitFor()
  console.log('PASS theme, mark style and an unsaved article survive a reload')

  // Deleting everything needs the typed word
  await page.goto(root + 'center.html#settings/privacy')
  await page.getByRole('button', { name: '删除全部数据' }).click()
  const confirm = page.getByRole('button', { name: '全部删除' })
  assert.equal(await confirm.isDisabled(), true)
  await page.getByRole('dialog').locator('input').fill('删除')
  await confirm.click()
  await until(async () => !Object.keys((await library(worker)).cards).length, 'everything is deleted')
  assert.deepEqual(errors, [])
  console.log('PASS deleting everything asks for a typed confirmation')
} finally {
  await ctx.close()
}
