import {test} from 'node:test'
import assert from 'node:assert/strict'
import {once} from 'node:events'
import {generateVAPIDKeys, generateRequestDetails} from 'web-push'
import {relay,subscription} from './relay.mjs'

const keys=generateVAPIDKeys()
const sample = {endpoint:'https://fcm.googleapis.com/fcm/send/example',keys:{auth:Buffer.alloc(16,7).toString('base64url'),p256dh:keys.publicKey}}
test('仅接受支持的推送服务及订阅格式',()=>{
  for(const endpoint of ['http://fcm.googleapis.com/test','https://127.0.0.1/private/path','https://fcm.googleapis.com.example.org/123456789','https://foo@web.push.apple.com/123456789']) {
    assert.throws(()=>subscription({...sample,endpoint}))
  }
  assert.throws(()=>subscription({...sample,keys:{...sample.keys,auth:'wrong'}}))
  const request=generateRequestDetails(subscription(sample),'inbox',{vapidDetails:{...keys,subject:'mailto:test@example.org'}})
  assert.equal(request.endpoint,sample.endpoint)
})
async function fixture(t, send) {
  const cursors = {1:50,2:70}
  const r=relay({file:':memory:',key:keys.publicKey,latest:id=>cursors[id],
    identify:header=>Number(header.split(' ')[1]),send})
  r.server.listen(0,'127.0.0.1')
  await once(r.server,'listening')
  t.after(()=>r.close())
  const request=(user,method='POST',body=sample)=>fetch('http://127.0.0.1:'+r.server.address().port+'/api/device/subscription',{
    method, headers:user?{Authorization:'Bearer '+user}:{},body:JSON.stringify(body)
  })
  return {...r,cursors,request}
}
test('订阅、鉴权、账号隔离、仅推新增、退订',async t=>{
  const sent=[]
  const {request,tick,cursors}=await fixture(t,async (_,text)=>sent.push(text))
  assert.equal((await request(0)).status,401)
  const {data}=await (await request(1)).json()
  assert.ok(data.id)
  assert.equal((await request(2)).status,409)
  await request(2,'DELETE',data)
  await tick()
  assert.equal(sent.length,0)
  cursors[1]++
  await Promise.all([tick(),tick()])
  await tick()
  assert.deepEqual(sent,['inbox'])
  await request(1,'DELETE',data)
  cursors[1]++
  await tick()
  assert.equal(sent.length,1)
})
test('暂时失败重试，过期端点移除',async t=>{
  let calls=0
  const {request,tick,cursors}=await fixture(t,async ()=>{throw {statusCode:++calls===1?503:410}})
  await request(1)
  cursors[1]++
  await tick();await tick();await tick()
  assert.equal(calls,2)
})
