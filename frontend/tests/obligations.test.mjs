import test from 'node:test'
import assert from 'node:assert/strict'
import { readBoard, boardQuery, returnToBoard, dueLabel, validAmount, yuan } from '../pc-portal/src/utils/obligations.js'

test('履约金额避免浮点舍入，限制为两位小数的正数', () => {
  for (const amount of ['0.01', '1', '3.5', '99999999999999.99']) assert.ok(validAmount(amount))
  for (const value of ['0', '0.00', '0.001', '-1', '9e4', '.1', '3.', '100000000000000', '1 1']) assert.ok(!validAmount(value))
  assert.equal(yuan('99999999999999.99'), '¥99,999,999,999,999.99')
  assert.equal(yuan('1000.1'), '¥1,000.10')
  assert.equal(yuan(null), '')
})

test('履约日期按服务端剩余天数与各节点的提醒范围显示，已完成和已取消不再预警', () => {
  const item = { status: 'OPEN', remindDays: 7 }
  assert.deepEqual([-1, 0, 1, 7, 8].map(daysLeft => dueLabel({ ...item, daysLeft })),
    ['已逾期 1 天', '今天到期', '1 天后到期', '7 天后到期', '待履约'])
  assert.equal(dueLabel({ ...item, remindDays: 0, daysLeft: 1 }), '待履约')
  assert.equal(dueLabel({ status: 'DONE', daysLeft: -10 }), '已完成')
  assert.equal(dueLabel({ status: 'CANCELED', daysLeft: 0 }), '已取消')
})

test('履约筛选回跳仅保留支持的字段和有效日期，忽略伪造的回跳地址', () => {
  const filters = { bucket: 'OVERDUE', category: 'RECEIVE', fromDate: '2028-02-29', assignee: '王经理', keyword: '采购' }
  const query = { ...filters, page: '2' }
  assert.deepEqual(boardQuery(filters, 2), query)
  assert.deepEqual(returnToBoard({ ...query, from: 'https://example.org', plan: '9' }), { name: 'Obligations', query })
  assert.deepEqual(readBoard({ bucket: 'x', category: 'XX', fromDate: '2026-02-29', toDate: '2027-13-01',
    keyword: ['x'], page: '0' }), { filters: { bucket: 'ALL' }, page: 1 })
  assert.deepEqual(boardQuery({ bucket: 'ALL' }, 1), {})
})
