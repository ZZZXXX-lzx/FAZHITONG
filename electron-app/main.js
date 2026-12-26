const { app } = require('electron')
const { start } = app.isPackaged
  ? require('./electron/desktop.cjs')
  : require('../frontend/pc-portal/electron/desktop.cjs')

start({ dual: true, dev: !app.isPackaged })
