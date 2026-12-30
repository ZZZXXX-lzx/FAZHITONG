import test from 'node:test'
import assert from 'node:assert/strict'
import { mergeArticles, caseEntry, reviewFlags, reportContent } from '../pc-portal/src/utils/searchReport.js'

const law = { id: 1, title: '示例法', status: '收录版本', effectiveDate: '2026-01-01', sourceUrl: 'https://flk.npc.gov.cn/' }
const rows = [{ id: 3, articleNo: '第十条', content: '甲' }, { id: 4, articleNo: '第十条之一', content: '乙' }]

test('同版法条合并去重并按原文排序，同名不同版本分列提示', () => {
  let items = mergeArticles([], law, rows, [4])
  items = mergeArticles(items, law, rows, [3, 4])
  assert.deepEqual(items[0].articles, rows)
  assert.deepEqual(reviewFlags(items[0], items, '2026-01-01'), [])
  items = mergeArticles(items, { ...law, id: 2, editionLabel: '历史版本' }, rows, [3])
  assert.equal(items.length, 2)
  assert.deepEqual(reviewFlags(items[1], items, '2025-12-31'), ['同名多版本', '历史版本', '施行或生效日晚于核对日'])
})

test('合并时不丢弃已选但已缺失的条文，不接受空正文', () => {
  const items = mergeArticles([], law, rows, [4])
  assert.throws(() => mergeArticles(items, law, rows.slice(0, 1), [3]), /缺失/)
  assert.throws(() => mergeArticles([], law, [{ id: 3, content: ' ' }], [3]), /缺失/)
  assert.equal(items[0].articles[0].id, 4)
})

test('报告只导出勾选片段，保留不再参照提示、编号，屏蔽非法地址', () => {
  const entry = caseEntry({ id: 1, retired: true, judgmentResult: '办理中' }, '某案', '案情正文', 'javascript:alert(1)', '123')
  entry.parts[0].included = false
  const text = reportContent([entry], '', '核实案情')
  assert.match(text, /已通知不再参照/)
  assert.match(text, /入库编号 123/)
  assert.match(text, /办理中/)
  assert.doesNotMatch(text, /案情正文|javascript:/)
})

test('旧状态未被其他版本标签遮盖，不将缺少日期或链接视为有效', () => {
  const items = mergeArticles([], { ...law, effectiveDate: '', sourceUrl: '', status: '已废止', editionLabel: '资料快照' }, rows, [3])
  assert.deepEqual(reviewFlags(items[0], items, ''), ['已废止','缺少施行或生效日','缺少原文链接'])
})
