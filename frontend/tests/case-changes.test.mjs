import test from 'node:test'
import assert from 'node:assert/strict'
import { changes, changesCsv, filterEvents } from '../pc-portal/src/utils/caseChanges.js'
const first = {
  caseId: 7,
  foundAt: '2026-12-03T23:59:59',
  kind: 'CHANGED',
  changedFields: 'source,full_text',
  isRead: 0,
}
const list = [
  first,
  { ...first, changedFields: null, isRead: 1 },
  { ...first, foundAt: '2026-12-04', kind: 'REMOVED', changedFields: null },
]
test('多字段与旧记录兼容，不显示未知字段', () => {
  assert.equal(changes(first), '来源、正文')
  assert.equal(changes(list[1]), '无字段明细')
  assert.equal(changes(list[2]), '')
  assert.equal(changes({ ...first, changedFields: 'constructor,__proto__' }), '无字段明细')
})
test('组合筛选包含结束日，未读和字段精确匹配', () => {
  assert.deepEqual(filterEvents(list, { only: true, from: '2026-12-03', to: '2026-12-03' }), [first])
  assert.deepEqual(filterEvents(list, { field: 'full_text' }), [first])
  assert.deepEqual(filterEvents(list, { field: 'text' }), [])
  assert.deepEqual(filterEvents(list, { kind: 'REMOVED' }), [list[2]])
})
test('导出限定内容且防止公式注入', () => {
  const csv = changesCsv([{ ...first, foundAt: '=1+1', summary: '私密文本' }])
  assert.ok(csv.includes("'=1+1"))
  assert.ok(csv.includes('来源、正文'))
  assert.ok(!csv.includes('私密文本'))
})
