import test from 'node:test'
import assert from 'node:assert/strict'
import { lawStamp, lawChanges } from '../pc-portal/src/utils/lawChanges.js'
const row = { id: 2, revision: 1, status: '收录版本', publishDate: '2022-01-01', effectiveDate: '2022-06-01', sourceState: 'ok' }
const old = JSON.stringify([[2, 1, row.status, row.effectiveDate, row.publishDate]])
test('升级旧关注不误报，来源变动和效力标记会提醒', () => {
  assert.deepEqual(lawChanges(old, lawStamp([row])), [])
  const next = lawStamp([{ ...row, sourceState: 'review', editionLabel: '已废止', revision: 2 }])
  assert.match(lawChanges(old, next).join(), /待复核/)
  assert.match(lawChanges(old, next).join(), /已废止/)
  assert.deepEqual(lawChanges(next, next), [])
})
test('按版本编号匹配，缺失版本提示人工确认，空数据不覆盖原记录', () => {
  const other = { ...row, id: 1 }
  assert.deepEqual(lawChanges(lawStamp([other,row]), lawStamp([row,other])), [])
  assert.match(lawChanges(old, lawStamp([other])).join(), /新增收录.*本次未检出/)
  assert.throws(() => lawChanges(old, '[]'))
})
