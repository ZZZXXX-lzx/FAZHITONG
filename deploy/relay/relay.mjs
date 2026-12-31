import { DatabaseSync } from 'node:sqlite'
import { createServer } from 'node:http'
import { randomUUID } from 'node:crypto'
import { sendNotification } from 'web-push'

const providers = new Set(['fcm.googleapis.com','updates.push.services.mozilla.com','web.push.apple.com'])
export function subscription(value) {
  const url = new URL(value.endpoint)
  if (url.protocol !== 'https:' || !providers.has(url.hostname) || url.username || url.password ||
      url.port || url.hash || url.pathname.length < 10 || url.href.length > 2048) throw Error('endpoint')
  const { p256dh, auth } = value.keys
  if (![p256dh,auth].every(s => typeof s === 'string' && /^[A-Za-z0-9_-]+$/.test(s))
      || Buffer.from(p256dh,'base64url').length !== 65 || Buffer.from(auth,'base64url').length !== 16) throw Error('keys')
  return {endpoint:url.href,keys:{p256dh,auth}}
}

export function relay({ file, key, identify, latest, send = sendNotification }) {
  const db = new DatabaseSync(file)
  db.exec('CREATE TABLE IF NOT EXISTS devices (id TEXT PRIMARY KEY, owner INTEGER, endpoint TEXT UNIQUE, data TEXT, cursor INTEGER, expires INTEGER)')
  const clear = () => db.prepare('DELETE FROM devices WHERE expires <= ?').run(Date.now())
  const remove = db.prepare('DELETE FROM devices WHERE id=? AND owner=?')
  const server = createServer(async (req,res) => {
    const reply = (code,data=null) => {
      res.writeHead(code || 200, {'Content-Type':'application/json','Cache-Control':'no-store'})
      res.end(JSON.stringify({code,data}))
    }
    if (req.method === 'GET' && req.url === '/api/device/key') return reply(0,key)
    if (!['POST','DELETE'].includes(req.method) || req.url !== '/api/device/subscription') return reply(404)
    if (!req.headers.authorization?.startsWith('Bearer ')) return reply(401)
    try {
      const user = await identify(req.headers.authorization)
      if (!Number.isSafeInteger(user) || user <= 0) return reply(401)
      let body = ''
      for await (const chunk of req) {
        body += chunk
        if (body.length > 4096) return reply(413)
      }
      const input = JSON.parse(body)
      if (req.method === 'DELETE') {
        remove.run(String(input.id),user)
        return reply(0)
      }
      const device = subscription(input)
      const cursor = await latest(user)
      clear()
      const old = db.prepare('SELECT owner FROM devices WHERE endpoint=?').get(device.endpoint)
      if (old && old.owner !== user) return reply(409)
      if (!old && db.prepare('SELECT count(*) n FROM devices WHERE owner=?').get(user).n >= 10) return reply(429)
      const id = randomUUID()
      const expires = Date.now()+30*86400000
      db.prepare('INSERT OR REPLACE INTO devices VALUES (?,?,?,?,?,?)')
        .run(id,user,device.endpoint,JSON.stringify(device),cursor,expires)
      reply(0,{id,expires})
    } catch { reply(400) }
  })
  let running = false
  async function tick() {
    if (running) return
    running = true
    try {
      clear()
      const pending = new Map()
      for (const device of db.prepare('SELECT * FROM devices').all()) {
        if (!pending.has(device.owner)) pending.set(device.owner,await latest(device.owner))
        const last = pending.get(device.owner)
        if (last <= device.cursor || !db.prepare('SELECT 1 FROM devices WHERE id=?').get(device.id)) continue
        try {
          await send(JSON.parse(device.data),'inbox',{TTL:120,timeout:8000})
          db.prepare('UPDATE devices SET cursor=? WHERE id=?').run(last,device.id)
        } catch (err) {
          if ([404,410].includes(err.statusCode)) remove.run(device.id,device.owner)
        }
      }
    } finally { running = false }
  }
  return {server,tick,close(){ server.close();db.close() }}
}
