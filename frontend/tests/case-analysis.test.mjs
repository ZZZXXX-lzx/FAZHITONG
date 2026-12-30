import test from 'node:test'
import assert from 'node:assert/strict'
import { analyze, analysisText } from '../pc-portal/src/views/c/studio/analysis.js'
import { redact } from '../pc-portal/src/views/c/studio/core.js'
const loan = (files = [], facts = '双方于2025年2月4日签署借款合同，约定1万元。') => ({
  facts,
  files,
  scene: '借款追讨',
})
const f = {
  name: '转账截图',
  text: '2024年2月29日转账10,000元。',
  origin: '当事人',
  purpose: '交付',
  verified: true,
  pages: 2,
}
test('案情与证据分开，按有效日期排序，页码随排序更新', () => {
  const a = analyze(loan([f, { name: 'B', text: '2025-02-29 无效。2025/03/02 还款。' }]))
  assert.deepEqual(
    a.dates.map((d) => d.date),
    ['2024-02-29', '2025-02-04', '2025-03-02'],
  )
  assert.equal(a.dates[1].source, '案情陈述')
  assert.match(a.dates[2].source, /证据 2.*P3/)
  assert.equal(a.issues[1].links[0].index, 0)
})
test('陈述、文件名和证明目的不能填补正文缺口', () => {
  const a = analyze(loan([{ ...f, text: '', purpose: '转账' }]))
  assert.ok(a.issues.every((x) => !x.links.length))
  assert.equal(a.issues[0].claim.word, '借款合同')
  assert.ok(a.risks.some((r) => r.name === '证明目的待关联'))
})
test('否定表述及未经核对的原件单列', () => {
  const a = analyze(loan([{ ...f, text: '对方否认收到转账。' }]))
  assert.equal(a.issues[1].reason, '只有疑似否定表述')
  assert.match(a.risks.find((r) => r.name.includes('表述待辨')).basis, /否认/)
  assert.equal(analyze(loan([{ ...f, verified: false }])).issues[1].reason, '相关原件待核')
})
test('金额统一单位，保留不同口径的原文', () => {
  assert.ok(!analyze(loan([f])).risks.some((r) => r.name.includes('金额')))
  const a = analyze(loan([f], '收到款项，2300元。'))
  assert.equal(a.money[0].amount, 2300)
  assert.match(a.risks.find((r) => r.name.includes('金额')).basis, /2300 元/)
})
test('按场景提取并保留手工选择', () => {
  assert.equal(analyze({ facts: '劳动合同和加班工资', files: [] }).scene, '劳动争议')
  assert.equal(analyze(loan([], '劳动合同')).scene, '借款追讨')
  assert.equal(analyze({ facts: '', files: [] }).scene, '一般争议')
})
test('工作稿包含质证、人工意见、争议依据和常见号码遮盖', () => {
  const s = { ...loan([{ ...f, response: '待提交原件' }]), analysisNotes: '记录 13800138000' }
  const text = redact(analysisText(s))
  for (const part of ['待提交原件', '原始载体', '[手机]', '风险与补查依据', '庭审提纲', '转账截图'])
    assert.ok(text.includes(part))
  assert.ok(!text.includes('13800138000'))
})

test('同一争点的同词疑似否定与其他材料并列，补查任务保留双方依据', () => {
  const s = loan([f, { ...f, name: '回函', text: '对方否认收到转账。' }])
  const a = analyze(s)
  const risk = a.risks.find(r => r.name.includes('同词表述待比对'))
  assert.match(risk.basis, /转账截图/)
  assert.match(risk.basis, /回函/)
  assert.match(analysisText(s, a), /同词表述待比对 转账/)
  assert.equal(analyze(loan([f, f])).risks.some(r => r.name.includes('同词表述待比对')), false)
})
