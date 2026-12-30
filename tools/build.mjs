import { build } from 'esbuild'
import { Resvg } from '@resvg/resvg-js'
import { cp, mkdir, readFile, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { execFileSync } from 'node:child_process'

if (
  !['.cache/dictionary/meta.json', '.cache/dictionary/index.json', '.cache/ECDICT-LICENSE'].every((path) =>
    existsSync(path),
  )
)
  execFileSync(process.execPath, ['tools/dictionary.mjs'], { stdio: 'inherit' })
const pkg = JSON.parse(await readFile('package.json', 'utf8'))
const output = 'dist/chromium'
await mkdir(output, { recursive: true })
await build({
  entryPoints: { worker: 'src/worker.ts', inject: 'src/inject.tsx', app: 'src/app.tsx' },
  bundle: true,
  outdir: output,
  target: ['chrome120', 'firefox128', 'safari17'],
  jsx: 'automatic',
  jsxImportSource: 'preact',
  loader: { '.css': 'text' },
  minify: true,
  legalComments: 'none',
  define: {
    'process.env.NODE_ENV': '"production"',
    READWEAVE_SERVICE: JSON.stringify(process.env.READWEAVE_SERVICE || ''),
  },
})
const icons = {}
for (const size of [16, 32, 48, 128, 256]) {
  const png = new Resvg(await readFile('design/mark.svg'), { fitTo: { mode: 'width', value: size } })
    .render()
    .asPng()
  await writeFile(`${output}/icon${size}.png`, png)
  icons[size] = `icon${size}.png`
}
const html = (title, view) =>
  `<!doctype html><html lang="zh-CN"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light dark"><link rel="icon" href="icon48.png"><link rel="stylesheet" href="app.css"><title>${title} · 织读 Readweave</title></head><body data-view="${view}"><div id="root"></div><script src="app.js"></script></body></html>`
for (const [view, title] of Object.entries({ popup: '网页助手', center: '学习中心', side: '精读侧栏' }))
  await writeFile(`${output}/${view}.html`, html(title, view))
await cp('src/app.css', `${output}/app.css`)
await cp('assets/fonts', `${output}/fonts`, { recursive: true })
const pdf = 'node_modules/pdfjs-dist'
await mkdir(`${output}/pdf`, { recursive: true })
await cp(`${pdf}/legacy/build/pdf.min.mjs`, `${output}/pdf/pdf.mjs`)
await cp(`${pdf}/legacy/build/pdf.worker.min.mjs`, `${output}/pdf/pdf.worker.mjs`)
await cp(`${pdf}/cmaps`, `${output}/pdf/cmaps`, { recursive: true })
await cp('.cache/dictionary', `${output}/dictionary`, { recursive: true })
const notices = await Promise.all(
  [
    '.cache/ECDICT-LICENSE',
    ...['lucide-preact', 'preact', 'fflate', 'pdfjs-dist'].map((name) => `node_modules/${name}/LICENSE`),
  ].map(
    async (file) =>
      `${file.includes('ECDICT') ? 'ECDICT' : file.split('/')[1]}\n${await readFile(file, 'utf8')}`,
  ),
)
for (const name of ['NotoSerifSC', 'Literata'])
  notices.push(`${name}\n${await readFile(`assets/fonts/LICENSE-${name}.txt`, 'utf8')}`)
await writeFile(`${output}/THIRD-PARTY-NOTICES.txt`, notices.join('\n\n'))
await cp('LICENSE', `${output}/LICENSE`)
const manifest = {
  manifest_version: 3,
  version: pkg.version,
  name: '织读 Readweave · 自适应英语阅读',
  short_name: '织读',
  description: '把你每天打开的中文网页变成读得懂的中英混排，英语随水平逐渐变多。本机改写优先，原文随时可看。',
  icons,
  action: { default_title: '织读 · 英语阅读', default_popup: 'popup.html', default_icon: icons },
  options_ui: { page: 'center.html#settings', open_in_tab: true },
  background: { service_worker: 'worker.js' },
  permissions: ['activeTab', 'contextMenus', 'scripting', 'storage', 'unlimitedStorage', 'sidePanel'],
  optional_host_permissions: ['https://*/*', 'http://*/*'],
  side_panel: { default_path: 'side.html' },
  commands: {
    _execute_action: { suggested_key: { default: 'Alt+Shift+R' }, description: '打开织读' },
    'toggle-reading': {
      suggested_key: { default: 'Alt+Shift+E' },
      description: '开启或关闭当前页的英语阅读',
    },
    'pair-page': {
      suggested_key: { default: 'Alt+Shift+A' },
      description: '打开或关闭双语对照',
    },
    'toggle-mode': {
      suggested_key: { default: 'Alt+Shift+S' },
      description: '在日常、学习、全英文之间切换',
    },
  },
}
for (const platform of ['chromium', 'firefox', 'safari']) {
  const base = `dist/${platform}`
  if (platform !== 'chromium') await cp(output, base, { recursive: true, force: true })
  const config = structuredClone(manifest)
  if (platform === 'chromium')
    config.key =
      'MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAkL3YTNlYoV7FnWNrKEofXDXVP8PD0d6MxXwJic/jlk2QRzPXw1bnKxW+acapZcLT5eIZjBDJC5v6Pj/tD9aCTb4oDnJ+bbEQHWRAl6txwfZZlxGvGnoc3ldrwkBSxsOAMAeTOgrSgb3H6Vil9ir9FQG60s2lNhjkN7DApbxHt8CbJTGBpH0Ob8STCFvXh9gZAL1tagrLLwvCZ08nw1u4gPH5cyZOMxN3ZcrAyxQbkKBsGWMP1kbPAuxTJCIDUcG7Bt0zsEwQrM2CPk+0VCIJxtU1OnjFx5GkVVe4oCYz6xCJ0w4NaAHW0DUFN/9H9KhuZScVjM2YcXdtx8UFeUNjgwIDAQAB'
  if (platform !== 'chromium') {
    config.background = { scripts: ['worker.js'] }
    config.permissions = config.permissions.filter((name) => name !== 'sidePanel')
    delete config.side_panel
  }
  if (platform === 'firefox') {
    config.sidebar_action = { default_title: '织读', default_panel: 'side.html', open_at_install: false }
    config.browser_specific_settings = {
      gecko: {
        id: 'readweave@readweave.invalid',
        strict_min_version: '142.0',
        data_collection_permissions: {
          required: ['none'],
          optional: [
            'websiteContent',
            'websiteActivity',
            'browsingActivity',
            'authenticationInfo',
            'personalCommunications',
            'personallyIdentifyingInfo',
          ],
        },
      },
    }
  }
  if (platform === 'safari') config.background.persistent = false
  await writeFile(`${base}/manifest.json`, JSON.stringify(config, null, 2))
}
console.log(`Built Readweave ${pkg.version}: Chromium / Firefox / Safari web extension sources`)
