const { mkdirSync, copyFileSync, cpSync, rmSync } = require('node:fs')
const { join } = require('node:path')
const dir = join(__dirname, '.renderer')
rmSync(dir, { force: true, recursive: true })
mkdirSync(join(dir, 'electron'), { recursive: true })
for (const name of ['desktop.cjs', 'protocol.cjs', 'update.cjs']) {
  copyFileSync(join(__dirname, '../frontend/pc-portal/electron', name), join(dir, 'electron', name))
}
for (const [target, project] of [['portal','pc-portal'], ['admin','admin']]) {
  cpSync(join(__dirname, '../frontend', project, 'dist/desktop'), join(dir, target), { recursive: true })
}
