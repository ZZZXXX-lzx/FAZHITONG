import { execFileSync } from 'node:child_process'
import {
  copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync,
  renameSync, rmSync, writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { pathToFileURL } from 'node:url'

const index = 'index.html'
const history = '.web-releases.json'
const isAsset = name => typeof name === 'string' &&
  /^(?:assets\/[\w.-]+-[\w-]{8}\.(?:m?js|css|jpg|svg|png|woff2?)|workbox-[\da-f]{8}\.js)$/.test(name)

function files(dir, prefix = '') {
  return readdirSync(join(dir, prefix), { withFileTypes: true }).flatMap(entry => {
    const name = prefix + entry.name
    if (entry.isDirectory()) return files(dir, name + '/')
    if (!entry.isFile()) throw Error('不支持的构建文件 ' + name)
    return [name]
  })
}

// Only prune names recorded by this publisher. Import existing Vite bundles on
// the first upgrade so tabs opened before the publisher was installed still work.
function previousReleases(out) {
  if (!existsSync(join(out, index))) return []
  const record = join(out, history)
  if (existsSync(record)) {
    const saved = JSON.parse(readFileSync(record, 'utf8'))
    if (!Array.isArray(saved) || !saved.every(row => Array.isArray(row) && row.every(isAsset))) {
      throw Error('发布历史格式错误，请检查 ' + record)
    }
    return saved
  }
  const names = readdirSync(out)
  if (names.includes('assets')) names.push(...readdirSync(join(out, 'assets')).map(name => 'assets/' + name))
  return [names.filter(isAsset).sort()]
}

function replaceFile(dest, write) {
  mkdirSync(dirname(dest), { recursive: true })
  const temporary = dest + '.' + process.pid + '.tmp'
  try {
    write(temporary)
    renameSync(temporary, dest)
  } finally {
    rmSync(temporary, { force: true })
  }
}

export function publishWeb(stage, out) {
  const built = files(stage)
  const current = built.filter(isAsset).sort()
  if (!built.includes(index) || !current.length) throw Error('缺少入口文件或页面资源')
  // A truncated upload can contain CSS and some chunks but still lack its bootstrap.
  const html = readFileSync(join(stage, index), 'utf8')
  const entries = [...html.matchAll(/\b(?:src|href)=["']\/?(assets\/[^"'?#]+)["'?#]/g)].map(match => match[1])
  if (!entries.some(name => name.endsWith('.js')) || entries.some(name => !built.includes(name))) {
    throw Error('入口引用的页面资源不完整')
  }
  const previous = previousReleases(out)
  const releases = [current, ...previous.filter(row => row.join() !== current.join()).slice(0, 2)]
  const retained = new Set(releases.flat())

  // Publish entry documents last. Workbox was generated from an isolated
  // directory, so old assets remain addressable but never enter the new precache.
  for (const name of [...built.filter(file => file !== index && file !== 'sw.js'), index, 'sw.js']) {
    if (name === 'sw.js' && !built.includes(name)) continue
    replaceFile(join(out, name), dest => copyFileSync(join(stage, name), dest))
  }
  replaceFile(join(out, history), dest => writeFileSync(dest, JSON.stringify(releases)))
  for (const name of new Set(previous.flat())) {
    if (!retained.has(name)) rmSync(join(out, name), { force: true })
  }
}

function build() {
  const vite = join(process.cwd(), 'node_modules/vite/bin/vite.js')
  const run = args => execFileSync(process.execPath, [vite, 'build', ...args], { stdio: 'inherit' })
  // Explicit Vite builds (custom outDir, clean builds, watch, etc.) retain the CLI semantics.
  if (process.argv.length > 2) return run(process.argv.slice(2))
  const stage = mkdtempSync(join(tmpdir(), 'fazhitong-web-'))
  try {
    run(['--outDir', stage, '--emptyOutDir'])
    publishWeb(stage, join(process.cwd(), 'dist'))
  } finally {
    rmSync(stage, { recursive: true, force: true })
  }
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) build()
