import test from 'node:test'
import assert from 'node:assert/strict'
import { compareReports } from '../pc-portal/src/utils/reportReview.js'
import { caseEntry, mergeArticles } from '../pc-portal/src/utils/searchReport.js'

const item = caseEntry({ id: 3, focusPoints: '不可见片段' }, '案例', '公开案情', '', '3')
item.parts[1].included = false
const base = { name: '报告', notes: '', date: '', items: [item] }
const law = mergeArticles([], { id: 7, title: '法规' }, [{ id: 8, articleNo: '第一条', content: '原文' }], [8])[0]

test('新增或移除材料不暴露未勾选的段落', () => {
  const empty = { ...base, items: [] }
  for (const result of [compareReports(empty, base), compareReports(base, empty)]) {
    assert.match(result, /公开案情/)
    assert.doesNotMatch(result, /不可见片段/)
  }
})
test('同版法条正文变化、核对日期与研究说明', () => {
  const before = { ...base, items: [law] }
  const after = structuredClone(before)
  after.date = '2026-12-30'
  after.notes = '待确认'
  after.items[0].articles[0].content = '修订'
  const diff = compareReports(before, after)
  assert.match(diff, /共 3 项差异/)
  for (const text of ['原文', '修订', '待确认', after.date]) assert.ok(diff.includes(text))
})
test('已有材料移动与新增材料区分，比较相同版本无差异', () => {
  assert.match(compareReports(base, base), /未发现/)
  const pair = { ...base, items: [law, item] }
  assert.doesNotMatch(compareReports(base, pair), /已有材料顺序/)
  assert.match(compareReports(pair, { ...base, items: [item, law] }), /已有材料顺序/)
})
