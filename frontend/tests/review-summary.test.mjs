import test from 'node:test'
import assert from 'node:assert/strict'
import { collectReviews, summaryText } from '../pc-portal/src/views/c/studio/reviewSummary.js'

const item = (id, state = 'OPEN') => ({ id, state, question: '问题' + id, updatedAt: '2026-12-31' })
const snapshot = { revision: 7, counts: { unanswered: 21, answered: 0, resolved: 1 },
  items: Array.from({ length: 20 }, (_, i) => item(i+1)), more: true }

test('汇总跨页获取待办和已确认状态，按材料定位，导出仅包含筛选项', async () => {
  const calls = []
  const rows = await collectReviews(snapshot, async (page, resolved) => {
    calls.push([page, resolved])
    const last = { ...item(22, 'RESOLVED'), question: '【材料 #15 · 第23段】核对', reply: '已核查', feedback: '通过' }
    return { revision: 7, items: [resolved ? last : item(21)] }
  })
  assert.deepEqual(calls, [[2, false], [1, true]])
  assert.equal(rows.length, 22)
  assert.deepEqual(rows[21].location, { id: 15, number: 23 })
  const text = summaryText({ id: 1, title: '测试', revision: 7 }, rows.slice(21), '已确认')
  assert.match(text, /已核查/)
  assert.match(text, /通过/)
  assert.doesNotMatch(text, /问题/)
})
test('阻止汇总混合版本、重复意见和残缺分页', async () => {
  await assert.rejects(collectReviews(snapshot, async () => ({ revision: 8 })), /版本已变化/)
  await assert.rejects(collectReviews(snapshot, async () => ({ revision: 7, items: [item(1)] })), /数量不一致/)
  await assert.rejects(collectReviews(snapshot, async () => ({ revision: 7, more: true, items: [] })), /分页异常/)
})
