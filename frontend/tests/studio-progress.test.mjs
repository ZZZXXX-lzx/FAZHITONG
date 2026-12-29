import test from 'node:test'
import assert from 'node:assert/strict'
import {
  dayKey,
  deadline,
  reminders,
  finished,
  status,
  decide,
  toggleDone,
  updateTask,
  metrics,
  checks,
  pending,
  validProgress,
  closeText,
  differenceText,
} from '../pc-portal/src/views/c/studio/progress.js'
import { redact } from '../pc-portal/src/views/c/studio/core.js'
const day = '2026-12-29'
const task = () => ({ task: '补查', owner: '甲', reviewKey: 'a', reviewBasis: '依据', due: day, done: false })
test('本机日历跨年、闰日与三天边界', () => {
  assert.equal(dayKey(new Date(2026, 11, 29, 23, 59)), day)
  assert.equal(deadline({ due: '2027-01-01' }, day), '三天内到期')
  assert.equal(deadline({ due: '2027-01-02' }, day), '未到期')
  assert.equal(deadline({ due: '2024-02-29' }, '2024-03-01'), '已逾期')
  assert.equal(deadline({ due: '2025-02-29' }, day), '日期待核')
  assert.equal(deadline({}, day), '未定期限')
})
test('提醒按期限排序，待复核仍计入，普通任务完成后移除', () => {
  const rows = [
    { due: '2027-01-01' },
    { ...task(), done: true },
    { due: '2026-12-20' },
    { due: day, done: true },
  ]
  assert.deepEqual(reminders(rows, day), [rows[2], rows[1], rows[0]])
  assert.equal(status(rows[1]), '待复核')
  assert.equal(deadline(rows[1], day), '今日到期')
})
test('补查须提交才能复核，退回、通过及重开保留历史', () => {
  const t = task()
  assert.equal(decide(t, true, '乙', '已核'), false)
  toggleDone(t, true)
  assert.equal(decide(t, true, '', '复核'), false)
  assert.equal(decide(t, false, '乙', '缺回单'), true)
  assert.equal(status(t), '已退回')
  toggleDone(t, true, '甲', '已提交')
  assert.ok(decide(t, true, '乙', '一致'))
  assert.ok(finished(t))
  assert.equal(reminders([t], day).length, 0)
  toggleDone(t, false)
  assert.equal(finished(t), false)
  assert.equal(t.records.length, 5)
})
test('变更经办人与期限写入记录', () => {
  const t = task()
  assert.ok(updateTask(t, '乙', '交接', '2027-02-01', '丙'))
  assert.match(t.records[0].note, /甲 → 丙/)
  assert.match(t.records[0].note, /2026-12-29 → 2027-02-01/)
})
test('进度及清单不重复计入待复核任务，并保留归档说明', () => {
  const s = {
    files: [{ verified: true }],
    tasks: [{ ...task(), done: true }],
    closing: [...checks],
    closingNotes: '已交接',
    completedQuestions: ['核对'],
  }
  assert.deepEqual(metrics(s, ['核对'])[0], ['任务办结', 0, 1])
  assert.equal(pending(s, ['核对']).length, 1)
  assert.ok(decide(s.tasks[0], true, '乙', '确认'))
  assert.equal(pending(s, ['核对']).length, 0)
  assert.match(closeText(s, ['核对'], day), /已交接/)
})
test('旧工作档案可读取，拒绝异常记录', () => {
  assert.ok(validProgress({ tasks: [task()] }))
  assert.equal(validProgress({ tasks: [{ records: [null] }] }), false)
  assert.equal(validProgress({ tasks: [], closing: ['unknown'] }), false)
})
test('版本差异保留方向、忽略相同行并遮盖联系方式', () => {
  const text = redact(
    differenceText('旧版', '新版', [
      { value: '不变' },
      { removed: true, value: '旧行' },
      { added: true, value: '新行\n13800138000\n' },
    ]),
  )
  assert.match(text, /删除　旧行/)
  assert.match(text, /新增　新行/)
  assert.match(text, /新增　\[手机\]/)
  assert.doesNotMatch(text, /不变|13800138000/)
})
