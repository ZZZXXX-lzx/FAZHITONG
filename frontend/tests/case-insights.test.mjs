import test from 'node:test'
import assert from 'node:assert/strict'
import { signals, stages, rank, counts, report } from '../pc-portal/src/utils/caseInsights.js'
const seed = {
  id: 1,
  abstractText: '借款合同返还争议',
  causeName: '借款',
  judgmentBasis: '《案例测试》第一条',
}
test('只取首个可提取的来源，保留多个表述与证据', () => {
  const h = signals({ judgmentResult: '维持原判。驳回其再审申请。', fullText: '调解成功。' })
  assert.deepEqual(
    h.map((x) => x.label),
    ['维持原判或裁定', '驳回请求或起诉'],
  )
  assert.equal(h[0].from, '结果栏')
  assert.match(h[0].quote, /原判/)
})
test('结果段优先于摘要，常见请求与否定不计入', () => {
  assert.equal(
    signals({ fullText: '【裁判结果】维持原判。【典型意义】调解成功', abstractText: '判决支付款项' })[0].from,
    '正文结果段',
  )
  assert.deepEqual(signals({ abstractText: '请求法院判令支付。未达成和解协议。判决无需偿还。' }), [])
})
test('编号去重，排除基准案例和撤下资料，法条与文本共同计分', () => {
  const row = { ...seed, id: 2 }
  const ranked = rank(seed, [
    { ...seed, id: '1' },
    row,
    { id: 3, retired: true },
    { id: '2' },
    { ...row, id: 4, judgmentBasis: '《案例测试》第一条之一' },
  ])
  assert.deepEqual(
    ranked.map((x) => x.score),
    [100, 80],
  )
})
test('没有文本或依据时不补造相似度', () => {
  const [x] = rank({ id: 8 }, [{ id: 2 }])
  assert.equal(x.score, 0)
  assert.deepEqual(x.shared, [])
})
test('多标签统计每类每篇一次，未知记录单列，导出保留来源', () => {
  const rows = rank(seed, [
    { id: 3, source: '来源甲', judgmentResult: '维持原判，维持原判。判处有期徒刑。' },
    { id: 4 },
  ])
  assert.deepEqual(Object.fromEntries(counts(rows)), { 维持原判或裁定: 1, 刑事判处: 1, 未识别: 1 })
  assert.match(report(seed, rows, '测试'), /来源甲/)
})
test('案号按索引去重并回查对应的判决内容', () => {
  const n = '（2020）测民初123号'
  const r = { fullText: n + '民事判决：支付欠款。\n一审：示例法院' + n + '\n一审：' + n + '\n二审：无案号' }
  assert.deepEqual(stages(r), [{ stage: '一审', entry: '示例法院' + n, quote: n + '民事判决：支付欠款。' }])
})

import { focusMatches, focusQuote } from '../pc-portal/src/utils/caseInsights.js'
test('争议词对照仅选要点栏首个命中句，不混入诉请或推断立场', () => {
  const r = { id: 5, abstractText: '原告诉请赔偿', focusPoints: '争点。不能认定合同无效。合同另有约定。' }
  assert.equal(focusQuote(r, '赔偿'), '')
  assert.equal(focusQuote(r, '合同'), '不能认定合同无效。')
  const list = rank(seed, [r, { id: 6, abstractText: '合同' }])
  assert.equal(focusMatches(list, '  '), list)
  const picked = focusMatches(list, '合同')
  assert.equal(picked.length, 1)
  assert.match(report(seed, picked, '测试'), /要点原句 · 不能认定合同无效。/)
})

import { compareCourts, wording, mergeRanked } from '../pc-portal/src/utils/caseInsights.js'
test('分批排序与一次排序一致，重复记录不计入', () => {
  const data = [{ id: 2 }, { id: 3, abstractText: seed.abstractText }, { id: 4, retired: true }]
  const first = mergeRanked([], seed, [seed, data[0]])
  assert.deepEqual(mergeRanked(first, seed, data), rank(seed, data))
})
test('仅对照不同法院同组相反措辞，跳过是否和否定嵌套', () => {
  const cases = ['不予支持', '应予支持', '应当承担'].map((quote, i) => ({ quote, r: { courtName: '甲乙丙'[i] } }))
  assert.equal(compareCourts(cases, '甲', '乙').contrasts.length, 1)
  assert.equal(compareCourts(cases, '甲', '丙').contrasts.length, 0)
  assert.equal(compareCourts(cases, '甲', '甲').contrasts.length, 0)
  assert.deepEqual(wording('是否构成、构成要件、并非不构成、不能认定为合同').map(h => h.text), ['不能认定'])
})
