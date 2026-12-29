import test from 'node:test'
import assert from 'node:assert/strict'
import { readAgenda } from '../pc-portal/src/utils/agenda.js'
import {
  afterDays, backToReminders, detailLink, inboxQuery, inboxState, laterOptions,
  noticeLabel, reminderLink, snoozeChange, typesFor, windowsFor,
} from '../pc-portal/src/utils/inbox.js'

const personal = { reminders: false, page: 1, status: 'all', type: '' }
const today = '2027-12-30'
const event = { id: 13, itemDate: '2028-01-02', kind: 'EVENT', title: '会面', note: '内部记录', revision: 4 }

test('消息类型随账号身份变化，网址中的非法类别、原型键和页码不会变成请求条件', () => {
  assert.deepEqual(inboxState({ type: 'BIZ_RECEIVED', status: 'constructor', page: '01' }, 'USER'), personal)
  assert.deepEqual(inboxState({ type: ['BIZ_AID'], status: ['read'], page: '2147483648' }, 'USER'), personal)
  const types = role => typesFor(role).map(([key]) => key)
  assert.ok(types('LAWYER').includes('BIZ_RECEIVED'))
  assert.ok(!types('LAWYER').includes('BIZ_ENTERPRISE'))
  assert.ok(types('ENTERPRISE').includes('BIZ_ENTERPRISE'))
  assert.ok(!types('ENTERPRISE').includes('BIZ_LAWYER'))
  assert.equal(noticeLabel({ type: 'constructor' }), '站内消息')
})

test('仅保留阅读状态、筛选与分页，切换筛选后从首页开始', () => {
  const query = { type: 'BIZ_AID', status: 'unread', page: '5' }
  const state = inboxState({ ...query, title: '不复制到地址栏', kind: 'IP' }, 'USER')
  assert.deepEqual(inboxQuery(state, state.page), query)
  assert.deepEqual(inboxQuery(state), { type: 'BIZ_AID', status: 'unread' })
  assert.deepEqual(inboxQuery(personal), {})
  assert.equal(windowsFor('USER').OVERDUE, '已逾期')
  assert.equal(windowsFor('LAWYER').OVERDUE, '已逾期')
  assert.deepEqual(inboxState({ tab: 'reminders', kind: 'TASK', view: 'OVERDUE' }, 'USER'),
    { reminders: true, page: 1, kind: 'ALL', view: 'OPEN' })
})

test('提醒只定位单条有权查看的日程，恢复来源、页码时不接受外部地址', () => {
  const query = { tab: 'reminders', kind: 'EVENT', view: 'UPCOMING', page: '3' }
  const state = inboxState(query, 'USER')
  const target = reminderLink(event, state)
  assert.deepEqual(target.query, { month: '2028-01', day: '2028-01-02', kind: 'EVENT', itemId: '13' })
  assert.equal(readAgenda(target.query, 'USER', today).filters.itemId, event.id)
  assert.equal(readAgenda({ ...target.query, kind: 'TASK' }, 'USER', today), null)
  for (const extra of [{ kind: 'ALL' }, { day: undefined }, { itemId: '0' }, { itemId: ['2'] }]) {
    assert.equal(readAgenda({ ...target.query, ...extra }, 'USER', today), null)
  }
  const saved = { ...target.state.reminderReturn, path: '//example.org', title: '不应带出' }
  assert.deepEqual(backToReminders(saved, 'USER'), { name: 'Notifications', query })
  assert.deepEqual(backToReminders(null, 'USER').query, { tab: 'reminders' })
})

test('明天、三天后、一周后不得超过原日期，跨年、闰日和当天不产生重复选项', () => {
  assert.equal(afterDays('2028-02-28', 1), '2028-02-29')
  assert.deepEqual(laterOptions(today, today), [])
  assert.deepEqual(laterOptions(today, '2027-12-31'), [['2027-12-31', '事项当天']])
  assert.deepEqual(laterOptions(today, event.itemDate), [['2027-12-31', '明天'], ['2028-01-02', '事项当天']])
  assert.deepEqual(laterOptions('2028-02-23', '2028-03-02').map(([v]) => v),
    ['2028-02-24', '2028-02-26', '2028-03-01', '2028-03-02'])
})

test('延后或恢复仅传来源、版本和新旧日期，不携带标题、位置和备注', () => {
  const base = { id: 13, kind: 'EVENT', revision: 4, itemDate: event.itemDate }
  assert.deepEqual(snoozeChange(event, '2028-01-01'), { ...base, previous: null, remindOn: '2028-01-01' })
  assert.deepEqual(snoozeChange({ ...event, remindOn: '2028-01-01' }), { ...base, previous: '2028-01-01', remindOn: null })
})

test('业务消息只使用预置路由和正整数编号，系统消息不跳转', () => {
  const msg = { type: 'BIZ_RECEIVED', refId: 28, url: 'https://example.org' }
  assert.deepEqual(detailLink(msg).to, { path: '/lawyer/entrustments', query: { record: '28' } })
  assert.equal(detailLink({ ...msg, type: 'BIZ_ENTRUST' }).to.path, '/entrustments')
  assert.equal(noticeLabel(msg), '收到的委托 #28')
  assert.equal(noticeLabel({ ...msg, type: 'SYSTEM' }), '系统通知')
  for (const refId of [0, -2, ['1'], '01', '8/1', Number.MAX_SAFE_INTEGER + 1, undefined]) {
    assert.equal(detailLink({ ...msg, refId }), null)
  }
  for (const type of ['SYSTEM', 'constructor', 'BIZ_OTHER']) assert.equal(detailLink({ ...msg, type }), null)
})

test('协作消息按数字编号定位，撤回提醒没有链接', () => {
  const item = {type:'BIZ_STUDIO',refId:123}
  assert.deepEqual(detailLink(item).to,{path:'/studio',query:{tab:'team',ref:'123'}})
  assert.equal(detailLink({...item,refId:'../123'}),null)
  assert.equal(detailLink({...item,type:'BIZ_STUDIO_CLOSED'}),null)
  for (const role of ['USER','LAWYER','ENTERPRISE']) assert.ok(typesFor(role).some(([id])=>id===item.type))
})

test('法规提醒仅使用合法订阅编号并定位到当前账号', () => {
  const msg = {type:'BIZ_LAW',refId:61}
  assert.deepEqual(detailLink(msg).to,{path:'/studio',query:{tab:'laws',watch:'61'}})
  assert.equal(detailLink({...msg,refId:'61/2'}),null)
  assert.equal(inboxState({ type:'BIZ_LAW' },'USER').type,'BIZ_LAW')
})

test('案例追踪消息只能按有效追踪编号定位', () => {
  const item = {type:'BIZ_CASE_MATCH',refId:7}
  assert.deepEqual(detailLink(item).to,{path:'/case-watch',query:{watch:'7'}})
  assert.equal(detailLink({...item,refId:'-1'}),null)
  assert.equal(inboxState({type:item.type},'USER').type,item.type)
})

test('案例变动消息只能按有效追踪编号定位', () => {
  const item = {type:'BIZ_CASE_UPDATE',refId:7}
  assert.deepEqual(detailLink(item).to,{path:'/case-follow',query:{follow:'7'}})
  assert.equal(detailLink({...item,refId:'-1'}),null)
  assert.equal(inboxState({type:item.type},'USER').type,item.type)
})

test('feedback notification opens the referenced reply, including older pages', () => {
  const item = { type: 'BIZ_FEEDBACK', refId: 17 }
  assert.deepEqual(detailLink(item).to, { path: '/feedback', query: { record: '17' }, hash: '#history' })
  for (const refId of ['1/2', '0', '01', [1], '9007199254740992']) {
    assert.equal(detailLink({ ...item, refId }), null)
  }
})
