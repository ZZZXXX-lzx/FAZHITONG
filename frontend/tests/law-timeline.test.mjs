import test from 'node:test'
import assert from 'node:assert/strict'
import { evaluate, validDay, reportText, milestones } from '../pc-portal/src/utils/lawTimeline.js'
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

test('反向选日时按时间列出中间版本，同日公布施行合并，起日不重复计入', () => {
  const mid = { ...first, id: 3, publishDate: '2019-01-01', effectiveDate: '2019-01-01' }
  const rows = [next, mid, first]
  const dates = ['2020-02-29', '2018-03-01']
  const range = milestones(rows, ...dates)
  assert.deepEqual(range.events.map(x => [x.day, x.label]), [
    ['2019-01-01', '公布并施行'], ['2020-01-01', '公布'], ['2020-02-29', '施行'],
  ])
  assert.equal(range.events[0].previous, '2018-12-31')
  assert.equal(range.events[2].previous, '2020-02-28')
  const report = reportText('示例', dates.map(day => ({ day, result: evaluate(rows, day) })))
  assert.match(report, /2019-01-01　公布并施行/)
  assert.match(report, /不能据此推定旧版失效日/)
})

test('同日多版分列，日期缺失给提示，空区间和无效输入区分处理', () => {
  const rows = [next, { ...next, id: 4, publishDate: '' }]
  const range = milestones(rows, '2020-02-28', '2020-02-29')
  assert.equal(range.events.length, 2)
  assert.match(range.note, /1 个版本日期不全/)
  assert.equal(milestones(rows, next.publishDate, next.publishDate).events.length, 0)
  assert.equal(milestones(rows, '', next.publishDate), null)
  assert.match(evaluate([next], next.effectiveDate).notes.join(), /仅收录一个版本/)
})
