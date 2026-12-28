import test from 'node:test'
import assert from 'node:assert/strict'
import {
  classify,
  checklist,
  redact,
  rank,
  fees,
  conflicts,
  timeline,
  directory,
  clauses,
} from '../pc-portal/src/views/c/studio/core.js'
import { seal, unseal } from '../pc-portal/src/views/c/studio/vault.js'

test('time clues sort valid dates, reject reference numbers, preserve source', () => {
  const files = [
    { text: '2026-07-2-411-004 2024年2月29日 2023年2月29日' },
    { text: '2022 年 1 月 2 日、2023/04/01' },
  ]
  assert.deepEqual(
    timeline(files).map((x) => [x.date, x.id]),
    [
      ['2022-01-02', 2],
      ['2023-04-01', 2],
      ['2024-02-29', 1],
    ],
  )
  assert.deepEqual(
    directory([
      { name: 'A', pages: 3 },
      { name: 'B', pages: 1 },
    ]),
    ['证据 1　A　P1–3', '证据 2　B　P4'],
  )
})
test('scene-based expansion, ranking and gaps', () => {
  const scene = classify('借钱一直不还')
  assert.equal(scene[0], '借款追讨')
  assert.deepEqual(
    checklist(scene, [{ name: '汇款', text: '', purpose: '' }]).map((x) => x.ids),
    [[], [1], []],
  )
  assert.equal(
    rank(
      [
        { id: 1, causeName: '民间借贷' },
        { id: 2, causeName: '劳动争议' },
      ],
      '借钱一直不还',
    )[0].id,
    1,
  )
})
test('common identifiers removed and nonmatches preserved', () => {
  assert.equal(redact('13800138000 12345678912345678X a@b.co 100元'), '[手机] [证件号] [邮箱] 100元')
  assert.deepEqual(conflicts('甲公司，张三', ['甲 公 司', '乙公司', '张三']), ['甲 公 司', '张三'])
  assert.ok(clauses('付款 100 元')[1].excerpt)
})
test('billing rounds each item to cents', () => {
  assert.equal(
    fees([
      { rate: 200, minutes: 1 },
      { rate: 200, minutes: 1 },
    ]),
    6.66,
  )
})
test('archive round trip, wrong key and corrupted payload', async () => {
  const data = { notes: '示例' },
    pass = 'sample-secret-100'
  const blob = await seal(data, pass)
  assert.deepEqual(await unseal(blob, pass), data)
  await assert.rejects(unseal(blob, pass + 'x'))
  await assert.rejects(unseal(blob.slice(0, blob.size - 1), pass))
})
