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

import { batchEntries, checkEdition } from '../pc-portal/src/utils/searchReport.js'

test('批量加入保留原有材料，排除重复、演示和撤下记录，保留官方出处', () => {
  const row = { id: 2, source: 'https://www.court.gov.cn/shenpan/xiangqing/450721.html', abstractText: '标题\n案情' }
  const added = batchEntries([{ key: 'case:1' }], [
    { id: 1 }, row, { ...row, id: '2' }, { id: 3, retired: true }, { id: 4, source: 'SEED_REF' },
  ])
  assert.deepEqual(added.map(x => x.key), ['case:2'])
  assert.equal(added[0].source, row.source)
  assert.equal(added[0].parts[0].text, '案情')
})

test('报告保留选用的原版本，日期切换后不沿用不匹配的核验结果', () => {
  const old = { ...law, publishDate: '2025-01-01' }
  const next = { ...law, id: 2, publishDate: '2026-03-01', effectiveDate: '2026-04-01' }
  const [entry] = mergeArticles([], old, rows, [3])
  entry.check = checkEdition(entry, [old, next], '2026-07-01')
  const report = reportContent([entry], '2026-07-01', '')
  assert.match(report, /最近收录版不同/)
  assert.match(report, /2026-03-01/)
  assert.doesNotMatch(reportContent([entry], '2026-01-10', ''), /最近收录版不同|2026-03-01/)
  assert.equal(entry.law.id, old.id)
  assert.match(checkEdition(entry, [], '2026-07-01').warning, /信息已变化/)
  assert.match(checkEdition(entry, [{ ...old, sourceState: 'changed' }], '2026-07-01').warning, /无法唯一/)
})

import { validateReport } from '../pc-portal/src/utils/accountReport.js'

test('账号草稿保留法条顺序、案例勾选和核对日期', () => {
  const items = mergeArticles([], law, rows, [3, 4])
  items.push(caseEntry({ id: 2 }, '示例', '事实', '', '123'))
  items[1].parts[0].included = false
  const report = { schema: 1, name: '标题', notes: '说明', date: '2026-12-30', items }
  const saved = JSON.parse(JSON.stringify(report))
  assert.deepEqual(validateReport(saved), saved)
  assert.equal(saved.items[1].parts[0].included, false)
  assert.throws(() => validateReport({ ...saved, items: [...items, items[0]] }))
  assert.throws(() => validateReport({ ...saved, date: '2026-02-30' }))
  assert.throws(() => validateReport({ ...saved, schema: 2 }))
})

test('读取时拒绝破损材料和超出字节限制的草稿', () => {
  const report = { schema: 1, name: '', notes: '', date: '', items: mergeArticles([], law, rows, [3]) }
  report.items[0].articles[0].content = '字'.repeat(350000)
  assert.throws(() => validateReport(report), /1 MB/)
  report.items[0].articles = null
  assert.throws(() => validateReport(report), /格式/)
})
