// Use an isolated local gateway. No requests go to WeChat or public domains.
import { readFileSync } from 'node:fs'
import vm from 'node:vm'
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { setTimeout as delay } from 'node:timers/promises'
if (process.env.FZT_TEST_MODE !== 'isolated') throw Error('请使用隔离测试环境')
const api = 'http://127.0.0.1:' + Number(process.env.GATEWAY_PORT || 8080) + '/api'
const endpoint = 'https://gateway.test/api'
async function call(path, data, method = 'POST', header = {}) {
  const url = new URL(api + path)
  if (method === 'GET') url.search = new URLSearchParams(data)
  const response = await fetch(url, {method, headers:{...header,'content-type':'application/json'},
    body:method === 'GET' ? undefined : JSON.stringify(data)})
  return { statusCode:response.status, data:await response.json() }
}
let page
vm.runInNewContext(readFileSync(new URL('../wechat/pages/home.js',import.meta.url),'utf8'), {
  Page: definition => { page = definition },
  require: () => ({api:endpoint}),
  wx: {
    pageScrollTo() {},
    request({url, data, method, header, success, fail}) {
      assert.ok(url.startsWith(endpoint + '/'))
      call(url.slice(endpoint.length), data, method, header).then(success,fail)
    },
  },
})
page.setData = fields => Object.assign(page.data,fields)
async function done() {
  for (let n=0;n<600 && page.data.busy;n++) await delay(50)
  assert.equal(page.data.busy,false)
  assert.equal(page.data.error,'')
}
const select = tab => page.switchTab({currentTarget:{dataset:{tab}}})
for (const [tab, keyword] of [[0,'民法典'],[1,process.env.FZT_CASE_SAMPLE || '合同']]) {
  select(tab)
  page.setData({keyword})
  page.search()
  await done()
  assert.ok(page.data.rows.length)
  page.open({currentTarget:{dataset:{index:0}}})
  await done()
  assert.ok(page.data.detail.text)
  if (!tab && page.data.detail.total > 20) {
    page.turn({currentTarget:{dataset:{step:20}}})
    assert.match(page.data.detail.text,/第二十一条/)
  }
  page.close()
}
const account = 'wx'+randomBytes(6).toString('hex'), password = randomBytes(10).toString('hex')
const created = await call('/auth/register',{account,password,nickname:account,userType:'LAWYER'})
assert.equal(created.data.code,0)
select(2)
page.login({detail:{value:{account,password}}})
await done()
assert.ok(page.data.lawyer)
page.setData({question:'合同归档时应如何整理目录？'})
page.ask()
await done()
assert.ok(page.data.rows.length && page.data.answer)
const matter = await call('/consultation/case',{caseName:'材料整理示例'},'POST',{Authorization:'Bearer '+page.token})
assert.equal(matter.data.code,0)
select(3)
await done()
assert.equal(page.data.rows[0].title,'材料整理示例')
page.logout()
assert.equal(page.data.rows.length,0)
assert.equal(page.token,'')
console.log('WeChat page logic and gateway OK')
