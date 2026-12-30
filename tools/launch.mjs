import { chromium } from 'playwright'
import { existsSync } from 'node:fs'
import { cp, mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

export const build =
  process.env.READWEAVE_BUILD || fileURLToPath(new URL('../dist/chromium', import.meta.url))
export const channel =
  process.env.READWEAVE_BROWSER || (existsSync(chromium.executablePath()) ? 'chromium' : 'chrome')
// A test-only copy that may read a fixture site. The shipped manifest asks for no hosts.
export async function variant(hosts, from = build) {
  await mkdir('.cache', { recursive: true })
  const folder = await mkdtemp(resolve('.cache/variant-'))
  await cp(from, folder, { recursive: true })
  const manifest = JSON.parse(await readFile(folder + '/manifest.json', 'utf8'))
  if (manifest.host_permissions) throw Error('the build must not ask for hosts')
  await writeFile(folder + '/manifest.json', JSON.stringify({ ...manifest, host_permissions: hosts }))
  return folder
}
// Branded Chrome ignores --load-extension, so the extension is loaded through the debugging protocol.
export async function launch({
  hosts,
  viewport = { width: 1390, height: 950 },
  args = [],
  headless = true,
  profile = '',
} = {}) {
  const path = hosts ? await variant(hosts) : build
  const ctx = await chromium.launchPersistentContext(profile, {
    channel,
    headless,
    viewport,
    ignoreDefaultArgs: ['--disable-extensions'],
    args: ['--enable-unsafe-extension-debugging', '--mute-audio', ...args],
  })
  const browser = await ctx.browser().newBrowserCDPSession()
  const { id } = await browser.send('Extensions.loadUnpacked', { path })
  const find = () => ctx.serviceWorkers().find((item) => item.url().includes(id))
  const worker = find() || (await ctx.waitForEvent('serviceworker', { timeout: 12000 }))
  return { ctx, browser, id, path, worker, root: `chrome-extension://${id}/` }
}
// The library is split over many keys. Tests read it back as one object.
export function library(worker) {
  return worker.evaluate(async () => {
    const all = await chrome.storage.local.get(null)
    const parts = (prefix) => Object.entries(all).filter(([key]) => key.startsWith(prefix))
    return {
      ...all.data,
      days: all.days || {},
      chats: all.chats || [],
      cards: Object.assign({}, ...parts('cards:').map(([, value]) => value)),
      articles: Object.fromEntries(parts('article:').map(([, value]) => [value.id, value])),
    }
  })
}
// A first install opens the welcome page in its own tab.
export async function closeWelcome(ctx) {
  const find = () => ctx.pages().find((page) => page.url().endsWith('#welcome'))
  const page =
    find() ||
    (await ctx
      .waitForEvent('page', { predicate: (page) => page.url().endsWith('#welcome'), timeout: 3000 })
      .catch(find))
  await page?.close()
}
