// From a fresh copy of the source to a folder the browser can load. Started by 双击生成插件.cmd.
import { existsSync, readFileSync } from 'node:fs'
import { spawn, spawnSync } from 'node:child_process'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const folder = resolve(root, 'dist/chromium')
const windows = process.platform === 'win32'
const read = (path) => JSON.parse(readFileSync(resolve(root, path), 'utf8'))
const stop = (text) => {
  console.error('\n' + text)
  process.exit(1)
}
const npm = (...args) => spawnSync('npm', args, { cwd: root, stdio: 'inherit', shell: windows }).status === 0
if (Number(process.versions.node.split('.')[0]) < 22)
  stop(`Node.js ${process.versions.node} 太旧，请到 https://nodejs.org 安装 LTS 版。`)
const { version, dependencies, devDependencies } = read('package.json')
const ready = Object.entries({ ...dependencies, ...devDependencies }).every(([name, wanted]) => {
  const path = `node_modules/${name}/package.json`
  return existsSync(resolve(root, path)) && read(path).version === wanted
})
if (!ready) {
  console.log('第一步：下载依赖，需要联网，可能要几分钟。\n')
  if (!npm('ci')) stop('依赖没有下载成功。请检查网络，关掉占用这个文件夹的程序，再试一次。')
}
console.log('\n第二步：生成插件。第一次还要下载词典，会多等一会儿。\n')
if (!npm('run', 'build') || !existsSync(resolve(folder, 'manifest.json')))
  stop('插件没有生成成功。请把上面的报错发到 https://github.com/Rasmus0505/Readweave/issues')
console.log(`
织读 ${version} 已生成：
${folder}

打开 chrome://extensions/ 或 edge://extensions/，开启「开发者模式」，
点「加载已解压的扩展程序」，选择上面这个文件夹。已经装过就点「重新加载」。`)
if (windows) spawn('explorer', [folder], { detached: true, stdio: 'ignore' }).unref()
