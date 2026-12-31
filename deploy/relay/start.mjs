import mysql from 'mysql2/promise'
import { setVapidDetails } from 'web-push'
import { relay } from './relay.mjs'

const env = process.env
for (const field of ['PUSH_DB_USER','PUSH_DB_PASSWORD','DB_NAME','VAPID_CONTACT','VAPID_PUBLIC','VAPID_PRIVATE','PUSH_FILE']) {
  if (!env[field]) throw Error('缺少配置 ' + field)
}
process.umask(0o077)
setVapidDetails(env.VAPID_CONTACT,env.VAPID_PUBLIC,env.VAPID_PRIVATE)
const db = mysql.createPool({host:env.DB_HOST || '127.0.0.1',port:Number(env.DB_PORT || 3306),
  user:env.PUSH_DB_USER,password:env.PUSH_DB_PASSWORD,database:env.DB_NAME,connectionLimit:3})
const {server,tick} = relay({
  key:env.VAPID_PUBLIC,file:env.PUSH_FILE,
  async identify(authorization) {
    const response = await fetch('http://127.0.0.1:'+(env.GATEWAY_PORT || 8080)+'/api/user/me',{
      headers:{authorization},redirect:'error',signal:AbortSignal.timeout(5000),
    })
    if (!response.ok) return null
    const body = await response.json()
    return body.code === 0 ? body.data.userId : null
  },
  async latest(owner) {
    const [rows] = await db.execute('SELECT COALESCE(MAX(id),0) AS newest FROM notification WHERE user_id=? AND is_read=0',[owner])
    return rows[0].newest
  },
})
server.listen(8499,'127.0.0.1')
setInterval(()=>tick().catch(()=>console.error('推送查询失败，下一轮重试')),30000)
