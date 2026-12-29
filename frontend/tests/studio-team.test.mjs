import test from 'node:test'
import assert from 'node:assert/strict'
import { assignment } from '../pc-portal/src/views/c/studio/board.js'
import {
  batchKey,
  batchPayload,
  splitLines,
  trackedIssues,
  eligible,
  timeText,
  workloadCsv,
} from '../pc-portal/src/views/c/studio/team.js'
import { detailLink } from '../pc-portal/src/utils/inbox.js'

const team = [
  { id: 4, memberId: 14, label: '经办甲', duty: 'HANDLER' },
  { id: 5, memberId: 15, label: '复核乙', duty: 'REVIEWER' },
  { id: 6, memberId: 16, label: '协作丙', duty: 'BOTH' },
]
const row = {
  title: ' 核对材料 ',
  brief: ' 看原件 ',
  handlerMember: 4,
  reviewerMember: 5,
  due: '',
  privateNote: '不可发送',
}

test('选择团队成员时丢弃原先手输的登录名和编号', () => {
  const form = {
    ...row,
    caseId: 3,
    delegate: true,
    external: true,
    handler: { id: 7, account: '旧账号' },
    reviewer: { id: 9, account: '隐私' },
  }
  const payload = assignment(form, 1)
  assert.deepEqual(payload, {
    title: '核对材料',
    brief: '看原件',
    handler: null,
    reviewer: null,
    due: null,
    caseId: 3,
    handlerMember: 4,
    reviewerMember: 5,
  })
  const own = assignment({ ...form, delegate: false, external: false }, 1)
  assert.equal(own.handlerMember, undefined)
  assert.equal(own.reviewerMember, undefined)
  assert.throws(() => assignment({ ...form, handlerMember: 5 }, 1))
})
test('按确认分工选择成员，不允许在同一任务兼岗', () => {
  assert.deepEqual(
    eligible(team, 'HANDLER').map((m) => m.id),
    [4, 6],
  )
  assert.deepEqual(
    eligible(team, 'REVIEWER').map((m) => m.id),
    [5, 6],
  )
  for (const change of [
    { handlerMember: 5 },
    { reviewerMember: 4 },
    { handlerMember: 6, reviewerMember: 6 },
    { reviewerMember: 888 },
  ]) {
    assert.throws(() => batchPayload(null, '示例', [{ ...row, ...change }], team))
  }
})
test('粘贴时清理空行，只发送确认过的字段和明确选择的案件编号', () => {
  assert.deepEqual(splitLines(' 甲\r\n\n 乙 \r丙 '), ['甲', '乙', '丙'])
  assert.deepEqual(batchPayload({ id: 23, name: '已有案件', private: '未共享' }, '旧输入', [row], team), {
    caseId: 23,
    items: [{ title: '核对材料', brief: '看原件', due: null, handlerMember: 4, reviewerMember: 5 }],
  })
  const req = batchPayload(null, ' 甲 ', [{ title: '个人', brief: '' }], team)
  assert.deepEqual(req, {
    caseName: '甲',
    items: [{ title: '个人', brief: '', due: null, handlerMember: null, reviewerMember: null }],
  })
})
test('批次上限、补查独立复核、内容长度校验与精确行号', () => {
  for (const rows of [[], Array(31).fill(row)]) assert.throws(() => batchPayload(null, '测试', rows, team))
  for (const changes of [
    { title: ' ' },
    { title: '长'.repeat(301) },
    { brief: '长'.repeat(10001) },
    { handlerMember: null, reviewerMember: null, needsReview: true },
  ])
    assert.throws(() => batchPayload(null, '测试', [row, { ...row, ...changes }], team), /第 2 项/)
  assert.equal(batchPayload(null, '甲', Array(30).fill(row), team).items.length, 30)
  assert.throws(() => batchPayload(null, ' ', [row], team))
})
test('批次标识独立，消息链接只接受安全的成员记录编号', () => {
  const key = batchKey()
  assert.match(key, /^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/)
  assert.notEqual(batchKey(), key)
  assert.deepEqual(detailLink({ type: 'BIZ_TEAM', refId: 32 }).to, {
    path: '/studio',
    query: { tab: 'board', panel: 'members', member: '32' },
  })
  assert.equal(detailLink({ type: 'BIZ_TEAM', refId: '1/other' }), null)
})
test('复核意见支持纯说明，逐条跟踪会拒绝过长、重复和超过上限的条目', () => {
  assert.deepEqual(trackedIssues(' '), [])
  assert.deepEqual(trackedIssues(' 核对甲\n 核对乙 '), ['核对甲', '核对乙'])
  for (const t of ['1\n 1 ', '长'.repeat(1001), Array.from({ length: 13 }, (_, i) => i).join('\n')])
    assert.throws(() => trackedIssues(t))
})
test('工时显示按分钟换算，统计导出不泄露文字或执行用户输入', () => {
  assert.equal(timeText(0), '0 分钟')
  assert.equal(timeText(61), '1 小时 1 分钟')
  assert.equal(timeText(120), '2 小时')
  const csv = workloadCsv(
    {
      today: '2026-04-05',
      people: [
        { userId: 7, label: '=HYPERLINK("私人")', toHandle: 1, minutes: 42, entries: 2, answered: '-1+1' },
      ],
    },
    3,
    { from: '2026-04-01', to: '+SUM()' },
  )
  assert.equal(csv[0], '\ufeff')
  assert.ok(csv.includes('2026-04-05,3,2026-04-01,不限,7,1'))
  assert.ok(csv.endsWith(',2,42\r\n'))
  assert.doesNotMatch(csv, /HYPERLINK|私人|[+=]/)
})
