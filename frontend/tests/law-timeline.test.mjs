import test from 'node:test'
import assert from 'node:assert/strict'
import { evaluate, validDay, reportText } from '../pc-portal/src/utils/lawTimeline.js'
const first = {
  id: 1,
  publishDate: '2018-01-01',
  effectiveDate: '2018-03-01',
  status: '历史版本',
  sourceUrl: 'https://example.com/1',
}
const next = { ...first, id: 2, publishDate: '2020-01-01', effectiveDate: '2020-02-29', status: '收录版本' }
const run = (overrides = {}, d = '2020-02-29') => evaluate([first, { ...next, ...overrides }], d)
test('施行当日切换，前一天保留历史提示', () => {
  assert.equal(run().candidate.id, 2)
  assert.equal(run({}, '2020-02-28').candidate.id, 1)
  assert.match(run({}, '2020-02-28').candidate.flags[0], /历史版本/)
  assert.equal(run({}, '2017-05-01').candidate, null)
})
test('拒绝不真实的日历日期', () => {
  for (const d of ['', '2021-02-29', '2019-04-31', '2020-13-01', '2020-1-2']) assert.equal(validDay(d), false)
  assert.equal(validDay('2000-02-29'), true)
})
test('缺失日期、同日多版或效力异常时不误选旧版本', () => {
  for (const x of [
    { effectiveDate: '' },
    { publishDate: '' },
    { status: '已废止' },
    { sourceState: 'changed' },
    { sourceState: 'review' },
    { lawType: '国际条约' },
    { sourceUrl: 'javascript:bad' },
    { publishDate: '2020-03-05' },
  ])
    assert.equal(run(x).candidate, null)
  assert.equal(evaluate([next, { ...next, id: 4 }], next.effectiveDate).candidate, null)
})
test('未公布的新版本缺少施行日不妨碍较早日期检索', () => {
  assert.equal(run({ effectiveDate: null }, '2019-10-01').candidate.id, 1)
})
test('核验单保留来源和核验限制，排除无效链接', () => {
  const text = reportText('示例', [{ day: '2020-02-29', result: run({ sourceUrl: 'javascript:bad' }) }])
  assert.match(text, /过渡条款/)
  assert.match(text, /example.com/)
  assert.doesNotMatch(text, /javascript/)
})
