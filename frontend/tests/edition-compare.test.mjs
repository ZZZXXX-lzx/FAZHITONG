import assert from 'node:assert/strict'
import test from 'node:test'
import { alignEditions, compareText, filterComparison } from '../pc-portal/src/utils/editionCompare.js'

const law = (...entries) => ({ articles: entries.map(([articleNo, content]) => ({ articleNo, content })) })

test('edition comparison aligns the same article number and sorts additions and omissions numerically', () => {
  const a = law(['第十一条', '甲'], ['第十条', '原文'], ['第二条', '未变'])
  const b = law(['第２条', '未变'], ['第十条之一', '增补'], ['第10条', '修订'])
  const rows = alignEditions(a, b)
  assert.deepEqual(rows.map(x => x.key), ['2', '10', '10-1', '11'])
  assert.deepEqual(filterComparison(rows, '', true).map(x => x.key), ['10', '10-1', '11'])
  assert.equal(filterComparison(rows, '第十条', true)[0].after, '修订')
  assert.equal(filterComparison(rows, ' 第10条之1 ', true)[0].before, undefined)
  assert.equal(filterComparison(rows, '原文', false).length, 1)
  assert.equal(filterComparison(rows, '甲', true)[0].after, undefined)
  assert.equal(filterComparison(rows, '第二条', true).length, 0)
})

test('ambiguous and mixed numbering are never silently paired', () => {
  const a = law(['第一条', '甲'])
  for (const b of [law(['第一条', '甲'], ['第１条', '乙']), law(['其他', '甲']), law(['第一条', '']), { content: '文本' }, {}]) {
    assert.equal(alignEditions(a, b), null)
  }
  assert.deepEqual(alignEditions({ content: '旧' }, { articles: [], content: '新' }),
    [{ number: '正文', key: 'text', before: '旧', after: '新', changed: true }])
})

test('diff segments preserve all characters and use a bounded fallback for long texts', () => {
  const before = '原文 <i>“一”</i>。'
  const after = '修订 <i>“二”</i>。'
  const parts = compareText({ before, after })
  assert.ok(parts.before.some(p => p.removed))
  assert.ok(parts.after.some(p => p.added))
  for (const texts of [{ before, after }, { before, after: before }, { before: undefined, after }, { before: '新'.repeat(4000), after }]) {
    const diff = compareText(texts)
    for (const key of ['before', 'after']) assert.equal(diff[key].map(x => x.value).join(''), texts[key] || '')
  }
  assert.equal(compareText({ before: '甲'.repeat(4000), after }).before.length, 1)
})

test('a change of number shows a cross-reference only for uniquely identical text', () => {
  const a = law(['第一条', '相同的完整内容。'], ['第二条', '旧内容'], ['第三条', '重复'], ['第四条', '重复'])
  const b = law(['第二条', '相同的完整内容。'], ['第三条', '旧内容。'], ['第五条', '重复'])
  const rows = alignEditions(a, b)
  assert.deepEqual(rows[0].sameText, { before: '第二条' })
  assert.deepEqual(rows[1].sameText, { after: '第一条' })
  for (const row of rows.slice(2)) assert.equal(row.sameText, undefined)
})
