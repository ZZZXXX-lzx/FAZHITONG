import test from 'node:test'
import assert from 'node:assert/strict'
import { shouldAlert } from '../pc-portal/src/utils/alertRules.js'
const before = {unread:2,due:1}
const msg = {unread:3,due:1}
const due = {unread:2,due:2}
const allowed = (start,end,hour) => shouldAlert({quiet:true,start,end},before,msg,new Date(2026,1,1,hour))
test('设备分别筛选消息与到期事项',()=>{
  assert.equal(shouldAlert({messages:false},before,msg),false)
  assert.equal(shouldAlert({messages:false},before,due),true)
  assert.equal(shouldAlert({deadlines:false},before,due),false)
  assert.equal(shouldAlert({},before,before),false)
})
test('跨日静音含开始不含结束',()=>{
  assert.equal(allowed(22,8,22),false)
  assert.equal(allowed(22,8,7),false)
  assert.equal(allowed(22,8,8),true)
  assert.equal(allowed(22,8,21),true)
})
test('白天和全天静音',()=>{
  assert.equal(allowed(9,12,10),false)
  assert.equal(allowed(9,12,14),true)
  assert.equal(allowed(9,9,14),false)
})
