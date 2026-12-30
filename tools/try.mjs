import { chromium } from 'playwright'
import { existsSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawn } from 'node:child_process'
import { homedir } from 'node:os'
import { mkdir, mkdtemp, readFile } from 'node:fs/promises'
import { setTimeout as sleep } from 'node:timers/promises'
import assert from 'node:assert/strict'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const folder = resolve(root, 'dist/chromium')
const chrome = chromium.executablePath()
const address = 'chrome-extension://joapbphdhaecmlghemikjlnealafgjea/center.html#home'
if (!existsSync(chrome) || !existsSync(resolve(folder, 'manifest.json')))
  throw Error(
    '请先运行 npm ci、npm run build 和 npx playwright install chromium --no-shell，或直接将 dist/chromium 加载到日常浏览器。',
  )
const check = process.argv.includes('--check')
await mkdir(resolve(root, '.cache'), { recursive: true })
if (check) await mkdir(resolve(root, '.cache/proof'), { recursive: true })
const profile = check
  ? await mkdtemp(resolve(root, '.cache/launcher-'))
  : resolve(process.env.LOCALAPPDATA || homedir(), 'Readweave', 'TrialProfile')
const args = [
  '--user-data-dir=' + profile,
  '--no-first-run',
  '--no-default-browser-check',
  '--disable-sync',
  '--load-extension=' + folder,
  '--window-size=1370,900',
]
if (check) args.push('--headless=new', '--remote-debugging-port=0', '--mute-audio')
const child = spawn(chrome, [...args, address], { detached: !check, windowsHide: check, stdio: 'ignore' })
if (!check) child.unref()
else {
  try {
    const portFile = resolve(profile, 'DevToolsActivePort')
    for (let attempt = 0; attempt < 60 && !existsSync(portFile); attempt++) await sleep(150)
    const port = Number((await readFile(portFile, 'utf8')).split('\n')[0])
    const browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`)
    // A first start also opens the welcome page in its own tab.
    const find = () =>
      browser
        .contexts()[0]
        .pages()
        .find((item) => item.url() === address)
    for (let attempt = 0; attempt < 60 && !find(); attempt++) await sleep(150)
    const page = find()
    await page.setViewportSize({ width: 1390, height: 1110 })
    await page.getByRole('heading', { name: '从你本来就想读的东西开始' }).waitFor({ timeout: 9000 })
    assert.equal(page.url(), address)
    await page.screenshot({ path: resolve(root, '.cache/proof/start.png'), fullPage: true })
    await page.getByRole('button', { name: '试读一篇' }).click()
    await page.waitForSelector('.word-mark', { timeout: 5000 })
    const marked = page.locator('.reading-copy.changed').first()
    await marked.hover()
    await page
      .locator('.paragraph:has(.reading-copy.changed):hover .original-copy')
      .first()
      .waitFor({ state: 'visible', timeout: 4000 })
    await page.screenshot({ path: resolve(root, '.cache/proof/sample.png'), fullPage: true })
    await page.locator('.word-mark').first().click()
    await page.getByRole('button', { name: '加入复习' }).waitFor({ timeout: 4000 })
    await page.waitForFunction(
      async () =>
        Object.entries(await chrome.storage.local.get(null)).some(
          ([key, cards]) =>
            key.startsWith('cards:') &&
            Object.values(cards).some((card) => card.lookups === 1 && !card.saved),
        ),
      null,
      { timeout: 4000 },
    )
    console.log('PASS standalone trial → learning center → sample reading', browser.version())
    await browser.close()
  } finally {
    child.kill()
  }
}
