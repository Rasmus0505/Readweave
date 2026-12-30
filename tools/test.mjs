import { build } from 'esbuild'
import { mkdir, readdir, rm } from 'node:fs/promises'
import { spawnSync } from 'node:child_process'

// Bundling first keeps the tests independent of whether this Node build can strip TypeScript.
const output = '.cache/tests'
await rm(output, { recursive: true, force: true })
await mkdir(output, { recursive: true })
const names = (await readdir('tests')).filter((name) => name.endsWith('.test.mjs'))
await build({
  entryPoints: names.map((name) => 'tests/' + name),
  bundle: true,
  platform: 'node',
  format: 'esm',
  outdir: output,
  outExtension: { '.js': '.mjs' },
  jsx: 'automatic',
  jsxImportSource: 'preact',
  loader: { '.css': 'text' },
  logLevel: 'warning',
})
const result = spawnSync(process.execPath, ['--test', ...names.map((name) => `${output}/${name}`)], {
  stdio: 'inherit',
})
process.exit(result.status ?? 1)
