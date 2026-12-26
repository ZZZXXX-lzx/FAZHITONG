const { app } = require('electron')
const { start } = require('./desktop.cjs')

start({ dev: !app.isPackaged && process.argv.includes('--dev') })
