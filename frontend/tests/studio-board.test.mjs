import test from 'node:test'
import assert from 'node:assert/strict'
import {
  actionName,
  actorId,
  caseProgress,
  nextActor,
  assignment,
  permitted,
  progressText,
  taskDue,
} from '../pc-portal/src/views/c/studio/board.js'
import { detailLink, typesFor } from '../pc-portal/src/utils/inbox.js'

const row = { ownerId: 1, handlerId: 2, reviewerId: 3, stage: 'OFFERED' }
const form = {
  caseName: ' 项目甲 ',
  title: ' 处理第一项 ',
  due: '',
  brief: '',
  delegate: true,
  external: false,
  handler: { id: '2', account: ' 经办人 ', privateNotes: '忽略' },
  reviewer: { id: '3', account: '复核人' },
  clients: '未选择的客户',
  files: [{ text: '不共享' }],
  reviewKey: '不共享',
}
test('仅用明确填入的字段构造分派请求，隐藏角色的旧输入不会发送', () => {
  assert.deepEqual(assignment(form, 1), {
    caseName: '项目甲',
    title: '处理第一项',
    brief: '',
    due: null,
    handler: { id: 2, account: '经办人' },
    reviewer: null,
  })
  const copy = assignment({ ...form, caseId: 8, external: true, delegate: false }, 1)
  assert.equal(copy.caseId, 8)
  assert.equal(copy.handler, null)
  assert.equal(copy.reviewer.id, 3)
  assert.ok(!Object.hasOwn(copy, 'caseName'))
})
test('补查复核须分开账号，编号和登录名必须完整填写', () => {
  for (const fields of [
    { needsReview: true, delegate: false },
    { handler: { id: 1, account: '本人' } },
    { external: true, reviewer: form.handler },
    { handler: { id: '2', account: ' ' } },
    { title: ' ' },
    { caseName: ' ' },
    { title: '字'.repeat(301) },
  ])
    assert.throws(() => assignment({ ...form, ...fields }, 1))
})
test('只允许安全范围内的正整数账号和任务链接', () => {
  assert.equal(actorId('35'), 35)
  for (const id of [0, -1, null, 1.1, [1], '01', '2.5', 'abc', '2/3', '9e3', Number.MAX_SAFE_INTEGER + 1]) {
    assert.equal(actorId(id), null)
    assert.equal(detailLink({ type: 'BIZ_TASK', refId: id }), null)
  }
})
test('新任务与期限提醒直达任务详情，撤回消息不再提供链接', () => {
  for (const type of ['BIZ_TASK', 'BIZ_TASK_DUE']) {
    assert.deepEqual(detailLink({ type, refId: 6 }).to, {
      path: '/studio',
      query: { tab: 'board', task: '6' },
    })
    for (const role of ['USER', 'LAWYER', 'ENTERPRISE']) assert.ok(typesFor(role).some(([k]) => k === type))
  }
  assert.equal(detailLink({ type: 'BIZ_TASK_CLOSED', refId: 6 }), null)
})
test('接收前后与退回后的经办权限', () => {
  assert.deepEqual(permitted(row, 2), ['ACCEPT', 'DECLINE'])
  assert.deepEqual(permitted(row, 9), [])
  for (const stage of ['ACTIVE', 'RETURNED']) {
    const assigned = { ...row, stage }
    assert.deepEqual(permitted(assigned, 2), ['SUBMIT', 'NOTE'])
    assert.ok(!permitted(assigned, 1).includes('SUBMIT'))
    assert.equal(actionName(assigned, 'SUBMIT'), '提交复核')
  }
  assert.equal(actionName({ reviewerId: null }, 'SUBMIT'), '完成任务')
})
test('发起人和经办人不能代审，结案和撤回的入口与当前阶段一致', () => {
  const reviewing = { ...row, stage: 'REVIEW' }
  assert.deepEqual(permitted(reviewing, 3), ['APPROVE', 'RETURN', 'NOTE'])
  for (const u of [1, 2]) assert.ok(!permitted(reviewing, u).includes('APPROVE'))
  assert.deepEqual(permitted({ ...row, stage: 'DONE' }, 1), ['REOPEN', 'CANCEL'])
  for (const stage of ['DECLINED', 'CANCELLED', 'INVALID'])
    assert.deepEqual(permitted({ ...row, stage }, 1), [])
})
test('看板按服务端日期计算三天范围，跨年、闰日和已终止事项显示正确', () => {
  const due = (date, today, stage = 'REVIEW') => taskDue({ due: date, stage }, today)
  assert.equal(due('2028-01-02', '2027-12-30'), '三天内到期')
  assert.equal(due('2028-03-01', '2028-02-26'), '')
  assert.equal(due('2028-02-29', '2028-02-29'), '今日到期')
  assert.equal(due('2028-02-28', '2028-02-29'), '已逾期')
  for (const stage of ['CANCELLED', 'DECLINED', 'DONE'])
    assert.equal(due('2020-01-01', '2023-01-01', stage), '')
})
test('案件进度不将拒收和撤回计入分母，空案件不误报办结', () => {
  assert.equal(progressText({ total: 6, closed: 2, done: 3 }), '75%')
  assert.equal(progressText({ total: 1, closed: 1, done: 0 }), '暂无有效任务')
})

test('办理中只归经办，复核只归复核人，已关闭不计入分工和办结率', () => {
  const items = [
    { ...row, stage: 'OFFERED', due: '2026-12-27' },
    { ...row, stage: 'ACTIVE', due: '2026-12-30' },
    { ...row, stage: 'RETURNED', due: null },
    { ...row, stage: 'REVIEW', due: '2026-12-29' },
    ...['CANCELLED', 'DONE', 'DECLINED'].map((stage) => ({ ...row, stage, due: '2026-12-23' })),
  ]
  assert.deepEqual(items.map(nextActor), [2, 2, 2, 3, null, null, null])
  assert.deepEqual(caseProgress({ items, today: '2026-12-29' }), {
    total: 7,
    done: 1,
    closed: 2,
    late: 1,
    today: 1,
    undated: 1,
    pending: 4,
    percent: '20%',
    workloads: [
      { id: 2, handle: 3, review: 0, overdue: 1, earliest: '2026-12-27' },
      { id: 3, handle: 0, review: 1, overdue: 0, earliest: '2026-12-29' },
    ],
  })
})

test('全部撤回时不虚报办结，未知阶段不生成进度表', () => {
  const data = caseProgress({ items: [{ ...row, stage: 'CANCELLED' }], today: '2026-12-29' })
  assert.equal(data.percent, '暂无有效任务')
  assert.equal(data.workloads.length, 0)
  assert.throws(() => caseProgress({ items: [{ ...row, stage: 'FUTURE' }] }), /请刷新/)
})
