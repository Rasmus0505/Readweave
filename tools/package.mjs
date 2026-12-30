import { createHash } from 'node:crypto'
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises'
import { strict as assert } from 'node:assert'
import { unzipSync, zipSync } from 'fflate'

const { version } = JSON.parse(await readFile('package.json', 'utf8'))
const root = 'release'
await mkdir(root, { recursive: true })
const digest = (bytes) => createHash('sha256').update(bytes).digest('hex')
const sums = []
const stamp = new Date(2026, 0, 1)

async function archive(name, folder, paths) {
  const files = Object.fromEntries(
    await Promise.all(
      paths.sort().map(async (path) => {
        assert.ok(!path.startsWith('/') && !path.includes('..') && !path.includes('\\'), path)
        return [path, await readFile(`${folder}/${path}`)]
      }),
    ),
  )
  const filename = `Readweave-${version}-${name}.zip`
  const destination = `${root}/${filename}`
  await writeFile(destination, zipSync(files, { level: 6, mtime: stamp }))
  const bytes = await readFile(destination)
  const contents = unzipSync(bytes)
  assert.deepEqual(Object.keys(contents).sort(), paths)
  for (const path of paths) assert.ok(files[path].equals(contents[path]), `Verification failed: ${path}`)
  sums.push(`${digest(bytes)}  ${filename}`)
  console.log(`Verified ${filename}: ${paths.length} files, ${(bytes.length / 1048576).toFixed(2)} MiB`)
}

const fonts = [
  'LICENSE-Literata.txt',
  'LICENSE-NotoSerifSC.txt',
  'literata-latin-ext-wght-normal.woff2',
  'literata-latin-wght-italic.woff2',
  'literata-latin-wght-normal.woff2',
  'noto-serif-sc-chinese-simplified-400-normal.woff2',
  'noto-serif-sc-chinese-simplified-600-normal.woff2',
]
const assets = [
  'LICENSE',
  'manifest.json',
  'THIRD-PARTY-NOTICES.txt',
  'worker.js',
  'app.js',
  'app.css',
  'inject.js',
  'popup.html',
  'center.html',
  'side.html',
  ...[16, 32, 48, 128, 256].map((size) => `icon${size}.png`),
  ...fonts.map((name) => 'fonts/' + name),
  'pdf/pdf.mjs',
  'pdf/pdf.worker.mjs',
  ...(await readdir('dist/chromium/pdf/cmaps')).map((name) => 'pdf/cmaps/' + name),
  'dictionary/index.json',
  'dictionary/meta.json',
  ...Array.from({ length: 208 }, (_, index) => `dictionary/${Math.floor(index / 8)}-${index % 8}.json`),
]
for (const [folder, name] of [
  ['chromium', 'Chromium'],
  ['firefox', 'Firefox-temporary'],
  ['safari', 'Safari-source'],
]) {
  const base = `dist/${folder}`
  const manifest = JSON.parse(await readFile(`${base}/manifest.json`, 'utf8'))
  assert.equal(manifest.version, version)
  assert.equal(manifest.manifest_version, 3)
  assert.equal(manifest.host_permissions, undefined)
  assert.equal(manifest.content_scripts, undefined)
  assert.equal(!!manifest.background.service_worker, folder === 'chromium')
  assert.equal(!!manifest.browser_specific_settings, folder === 'firefox')
  const meta = JSON.parse(await readFile(`${base}/dictionary/meta.json`, 'utf8'))
  assert.equal(meta.entries, 586295)
  await archive(name, base, assets)
}

const source = [
  'LICENSE',
  '.github/workflows/verify.yml',
  '.github/workflows/release.yml',
  '.gitignore',
  'package.json',
  'package-lock.json',
  'tsconfig.json',
  'design/mark.svg',
  'README.md',
  '双击试用织读.cmd',
  '双击生成插件.cmd',
  '先看这里.txt',
  'docs/产品与验收.md',
  'docs/隐私与远程服务.md',
  ...['before-after', 'switch', 'pair', 'home', 'popup', 'drill', 'full'].map(
    (name) => `docs/images/${name}.png`,
  ),
  ...fonts.map((name) => 'assets/fonts/' + name),
  ...['README.md', 'package.json', 'package-lock.json', 'tsconfig.json', 'wrangler.jsonc'].map(
    (name) => 'server/' + name,
  ),
]
for (const [folder, pattern] of [
  ['server/src', /^[\w-]+\.ts$/],
  ['server/test', /^[\w-]+\.test\.mjs$/],
  ['src', /^[\w-]+(?:\.d)?\.(tsx?|css)$/],
  ['tools', /^[\w-]+\.mjs$/],
  ['tests', /^[\w-]+\.test\.mjs$/],
]) {
  for (const item of await readdir(folder, { withFileTypes: true })) {
    if (item.isFile() && pattern.test(item.name)) source.push(`${folder}/${item.name}`)
  }
}
await archive('Source', '.', source)
await writeFile(`${root}/SHA256SUMS.txt`, sums.join('\n') + '\n')
