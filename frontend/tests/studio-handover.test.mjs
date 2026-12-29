import test from 'node:test'
import assert from 'node:assert/strict'
import { actions, permitted } from '../pc-portal/src/views/c/studio/board.js'
import { batchKey } from '../pc-portal/src/views/c/studio/team.js'
import {
  batchLimit,
  handoverPayload,
  receivers,
  receiptCsv,
  toggleSelection,
} from '../pc-portal/src/views/c/studio/handover.js'

const roster = [
  { id: 11, memberId: 2, duty: 'BOTH' },
  { id: 12, memberId: 3, duty: 'BOTH' },
  { id: 13, memberId: 4, duty: 'HANDLER' },
  { id: 14, memberId: 5, duty: 'REVIEWER' },
  { id: 15, memberId: 6, duty: 'BOTH' },
]
const row = {
  id: 8,
  caseId: 1,
  ownerId: 1,
  title: '内部事项',
  handlerId: 2,
  reviewerId: 3,
  stage: 'RETURNED',
  revision: 17,
  duty: 'HANDLER',
  fileCount: 2,
}
const second = { ...row, id: 9, handlerId: 1, reviewerId: 2, duty: 'REVIEWER' }
const choices = receivers(1, 2, roster, [row])
const form = {
  sourceId: 2,
  operation: 'TRANSFER',
  rows: [row],
  options: choices,
  target: 4,
  reason: '  交接登记  ',
  confirmed: true,
}

test('目标使用账号编号，剔除原账号、另一分工和不匹配的团队成员', () => {
  assert.deepEqual(
    choices.map((m) => m.memberId),
    [1, 4, 6],
  )
  assert.deepEqual(
    receivers(1, 2, roster, [second]).map((m) => m.memberId),
    [3, 5, 6],
  )
  assert.deepEqual(receivers(1, 2, roster, []), [])
  assert.deepEqual(receivers(1, 1, roster, [row]), [])
})
test('跨分工必须整批匹配，发起人在任意一项兼任对方角色也不能接手', () => {
  assert.deepEqual(
    receivers(1, 2, roster, [row, second]).map((m) => m.memberId),
    [6],
  )
  assert.deepEqual(
    receivers(1, 2, roster, [{ ...row, reviewerId: 1 }]).map((m) => m.memberId),
    [3, 4, 6],
  )
  assert.throws(() => handoverPayload({ ...form, target: 13 }, batchKey()), /接手/)
})
test('跨页勾选保持旧版本，清除当前页不影响其他页', () => {
  const first = toggleSelection([], [row], true)
  const both = toggleSelection(first, [{ ...row, revision: 18 }, second], true)
  assert.deepEqual(both, [row, second])
  assert.deepEqual(toggleSelection(both, [row], false), [second])
  assert.deepEqual(first, [row])
})
test('超过30项不部分勾选，重复任务无法提交', () => {
  const rows = Array.from({ length: batchLimit }, (_, i) => ({ ...row, id: i + 1 }))
  assert.equal(toggleSelection([], rows, true).length, 30)
  assert.equal(handoverPayload({ ...form, rows }, batchKey()).items.length, 30)
  assert.throws(() => toggleSelection(rows, [{ ...row, id: 31 }], true), /30/)
  assert.throws(() => handoverPayload({ ...form, rows: [row, row] }, batchKey()), /不同/)
  assert.equal(rows.length, 30)
})
test('交接只提交确认过的账号、操作、说明与任务版本', () => {
  const id = batchKey()
  const payload = handoverPayload({ ...form, label: '不发送', keyword: '未提交检索' }, id)
  assert.deepEqual(payload, {
    requestId: id,
    sourceId: 2,
    targetId: 4,
    operation: 'TRANSFER',
    confirmed: true,
    reason: '交接登记',
    items: [{ taskId: 8, revision: 17 }],
  })
  assert.equal(handoverPayload({ ...form, operation: 'FILES' }, id).targetId, null)
  assert.equal(
    handoverPayload({ ...form, operation: 'SEAL', rows: [{ ...row, stage: 'DONE' }] }, id).targetId,
    null,
  )
})
test('拒绝空原因、未确认、目标失效、不合适的阶段或任务范围', () => {
  for (const bad of [
    { reason: ' ' },
    { reason: '字'.repeat(301) },
    { confirmed: false },
    { target: null },
    { target: 2 },
    { options: [] },
    { sourceId: 1 },
    { operation: 'ALL' },
    { operation: 'SEAL' },
    { operation: 'FILES', rows: [{ ...row, fileCount: 0 }] },
  ]) {
    assert.throws(() => handoverPayload({ ...form, ...bad }, batchKey()))
  }
  for (const invalid of [
    { id: 0 },
    { revision: -1 },
    { stage: 'DONE' },
    { stage: 'CANCELLED' },
    { stage: 'DECLINED' },
    { duty: 'OTHER' },
  ])
    assert.throws(() => handoverPayload({ ...form, rows: [{ ...row, ...invalid }] }, batchKey()))
})
test('回执只导出可信字段，剔除自由文本、公式和异常编号', () => {
  const receipt = {
    id: 32,
    operation: 'TRANSFER',
    sourceId: 2,
    targetId: 4,
    reason: '=1+1',
    createdAt: '2026-01-02 03:04:05',
    items: [{ ...row, taskId: 8, beforeStage: 'ACTIVE', afterStage: 'OFFERED', files: 2 }],
  }
  const csv = receiptCsv(receipt)
  assert.ok(csv.startsWith('\ufeff回执编号'))
  assert.match(csv, /32,2026-01-02 03:04:05,转交未办任务,2,4,1,8,经办,办理中,待接收,17,2\r\n$/)
  assert.doesNotMatch(csv, /内部事项|=1/)
  assert.doesNotMatch(
    receiptCsv({
      ...receipt,
      id: -10,
      createdAt: '=X',
      operation: 'constructor',
      items: [{ caseId: '+1', taskId: '=X', duty: '@X', beforeStage: '-X', afterStage: 'toString' }],
    }),
    /[=@+-]|constructor|toString/,
  )
})
test('办结关闭后禁止重新开放，原复核人可在更换经办人时继续写进展', () => {
  const sealed = { ...row, stage: 'DONE', handlerSealed: true }
  assert.deepEqual(permitted(sealed, 1), ['CANCEL'])
  assert.deepEqual(permitted(sealed, 2), [])
  assert.deepEqual(permitted({ ...row, stage: 'OFFERED', issues: {} }, 3), ['NOTE'])
  assert.deepEqual(permitted({ ...row, stage: 'OFFERED' }, 2), ['ACCEPT', 'DECLINE'])
  assert.equal(actions.SEAL, '关闭任务访问')
})
