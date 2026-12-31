const { app, BrowserWindow, Menu, dialog, net, protocol, shell } = require('electron')
const fs = require('node:fs')
const path = require('node:path')
const { parseEnv } = require('node:util')
const { createHandler, gatewayOrigin, loopback } = require('./protocol.cjs')

function configurations() {
  if (app.isPackaged) return process.env
  const envFile = path.resolve(__dirname, '../../../.env')
  const local = fs.existsSync(envFile) ? parseEnv(fs.readFileSync(envFile, 'utf8')) : {}
  return { ...local, ...process.env }
}

let downloading = false
async function getUpdate(win, url) {
  if (downloading) return
  downloading = true
  try {
    const {updateTarget,download} = require('./update.cjs')
    const target = updateTarget(url,app.getVersion(),gatewayOrigin(configurations()),process.platform,process.arch)
    if (!target) throw Error()
    const {response} = await dialog.showMessageBox(win,{
      message:'下载法智通 ' + target.version + ' 并校验文件？',detail:target.url,
      buttons:['取消','下载'],defaultId:0,cancelId:0,
    })
    if (response === 1) {
      const filename = await download(target,app.getPath('downloads'))
      shell.showItemInFolder(filename)
    }
  } catch {
    dialog.showErrorBox('暂时无法下载','请确认已配置 HTTPS 网关，且已发布对应平台的安装包与校验文件。')
  } finally { downloading = false }
}

function allowNavigation(win, home) {
  const trusted = new URL(home)
  win.webContents.on('will-navigate', (event, address) => {
    const url = new URL(address)
    if (url.protocol !== trusted.protocol || url.host !== trusted.host) event.preventDefault()
  })
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('fzt-update:') && trusted.protocol === 'fzt:' && trusted.host === 'portal') {
      getUpdate(win,url)
      return { action: 'deny' }
    }
    const target = URL.canParse(url) && new URL(url)
    if (target && ['http:', 'https:'].includes(target.protocol) && !target.username && !target.password) {
      dialog.showMessageBox(win, {
        message: '使用系统浏览器打开外部链接？', detail: target.href,
        buttons: ['取消', '打开'], cancelId: 0, defaultId: 0,
      }).then(({ response }) => {
        if (response === 1) return shell.openExternal(target.href)
      }).catch(() => dialog.showErrorBox('法智通', '打开链接失败'))
    }
    return { action: 'deny' }
  })
}

function start({ dual = false, dev = false } = {}) {
  const initial = dual && process.argv.includes('--mode=admin') ? 'admin' : 'portal'
  if (!dev) {
    protocol.registerSchemesAsPrivileged([{
      scheme: 'fzt', privileges: { standard: true, secure: true, supportFetchAPI: true },
    }])
  }

  app.whenReady().then(() => {
    const env = configurations()
    const root = app.getAppPath()
    if (!dev) {
      const roots = dual
        ? { portal: path.join(root, 'portal'), admin: path.join(root, 'admin') }
        : { portal: path.join(root, 'dist/desktop') }
      const handler = createHandler(roots, gatewayOrigin(env), url => net.fetch(url))
      protocol.handle('fzt', handler)
    }

    function open(mode) {
      const admin = mode === 'admin'
      const home = dev
        ? loopback(admin ? env.ADMIN_PORT || 3001 : env.PC_PORTAL_PORT || 3000)
        : 'fzt://' + mode + '/'
      const win = new BrowserWindow({
        width: 1360, height: 880, minWidth: 375, minHeight: 600,
        title: admin ? '法智通管理后台' : '法智通',
        webPreferences: {
          contextIsolation: true, sandbox: true, nodeIntegration: false,
          ...(!dual && { preload: path.join(__dirname, 'preload.cjs') }),
        },
      })
      allowNavigation(win, home)
      win.loadURL(home).catch(() => {
        if (win.isDestroyed()) return
        const msg = dev ? '请先启动前端开发服务器 ' + home : '无法读取打包的页面资源，请重新构建客户端。'
        dialog.showErrorBox('法智通启动失败', msg)
        win.close()
      })
    }

    if (dual) {
      Menu.setApplicationMenu(Menu.buildFromTemplate([
        {
          label: '法智通', submenu: [
            { label: '用户端', click: () => open('portal') },
            { label: '管理后台', click: () => open('admin') },
            { type: 'separator' }, { role: 'quit' },
          ],
        },
        { role: 'editMenu', label: '编辑' },
        { role: 'viewMenu', label: '视图' },
        { label: '帮助', submenu: [{ label: '关于法智通', click: () => app.showAboutPanel() }] },
      ]))
    }
    open(initial)
    app.on('activate', () => {
      if (!BrowserWindow.getAllWindows().length) open(initial)
    })
  }).catch(error => {
    dialog.showErrorBox('法智通启动失败', error.message)
    app.quit()
  })
  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit()
  })
}

module.exports = { start }
