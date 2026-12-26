import assert from 'node:assert/strict'
import test from 'node:test'
import { sourceLabel, sourceText } from '../pc-portal/src/utils/research.js'

test('复制来源保留模拟案例的标识，不出现批注、正文或内部编号', () => {
  const entry = { kind: 'CASE', id: 73942, note: '内部看法' }
  const source = { title: '示例', provider: 'SEED_REF', fullText: '全文', origin: '模拟法院' }
  assert.equal(sourceLabel(entry.kind, source), '模拟案例')
  assert.match(sourceText(entry, source), /模拟案例/)
  assert.doesNotMatch(sourceText(entry, source), /内部看法|全文|73942|SEED_REF/)
})

test('条文资料提示当前变化和来源边界，拒绝无效链接', () => {
  const entry = { kind: 'ARTICLE', targetId: 14 }
  const source = { title: '示例法规 · 第二条', sourceUrl: 'javascript:void(0)', state: 'CHANGED' }
  assert.match(sourceText(entry, source), /未录入来源链接/)
  assert.doesNotMatch(sourceText(entry, source), /javascript|已核验/)
  assert.match(sourceText(entry, source), /有变动/)
  source.sourceUrl = 'https://example.org/law/14'
  assert.match(sourceText(entry, source), /https:\/\/example.org\/law\/14/)
  assert.match(sourceText(entry, source), /核对原始来源/)
})
