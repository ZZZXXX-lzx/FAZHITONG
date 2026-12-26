import test from 'node:test'
import assert from 'node:assert/strict'
import { highlight } from '../pc-portal/src/utils/highlight.js'
import { afterLogin } from '../shared/redirect.js'
import { compareText, expiresIn, locateQuote } from '../pc-portal/src/utils/contracts.js'

test('登录回跳保留站内检索参数，拒绝站外路径、控制字符、登录循环和数组', () => {
  const path = '/cases?keyword=合同&page=2#list'
  assert.equal(afterLogin(path, '/lawyer'), path)
  for (const value of ['https://example.org', '//example.org', '/\\example.org', '/a\tb', '/login', '/register?x', '/', [path], null]) {
    assert.equal(afterLogin(value, '/lawyer'), value === '/' ? '/' : '/lawyer')
  }
})

test('只定位唯一的完整引用，不猜测缺失、重复或重叠的条款', () => {
  assert.deepEqual(locateQuote('第一条\n款项应到账。', ' 款项应到账 '), { before: '第一条\n', quote: '款项应到账', after: '。' })
  for (const quote of [null, ' ', '付款', '某某', '甲方']) {
    assert.equal(locateQuote('甲方某某某、甲方乙', quote), null)
  }
})

test('到期提醒包含今天及未来第 30 天，区分过期与未填日期', () => {
  assert.deepEqual([undefined, null, -1, 0, 1, 30, 31].map(expiresIn), ['', '', '已到期', '今天到期', '1 天后到期', '30 天后到期', ''])
})

test('正文对比可无损还原两版，包含空白、特殊字符和大段重写', () => {
  for (const [before, after] of [
    ['甲方应\n支付  100 元。\r\n', '甲方应\n支付 120 元。'],
    ['<b>新增</b> 📌', '修订后📎'], ['', ''], ['甲'.repeat(8000), '乙'.repeat(8000)],
  ]) {
    const { parts } = compareText(before, after)
    assert.equal(parts.filter(part => !part.added).map(part => part.value).join(''), before)
    assert.equal(parts.filter(part => !part.removed).map(part => part.value).join(''), after)
  }
})

test('检索高亮只匹配原文，保留大小写、特殊字符及重叠词中的长词', () => {
  assert.equal(highlight('合同法<文书> & LPR', ['合同', '合同法', 'mark', 'kw', 'amp', 'lpr', 'lpr']),
    '<mark class="kw">合同法</mark>&lt;文书&gt; &amp; <mark class="kw">LPR</mark>')
  assert.equal(highlight('[a].*', ['[a].*']), '<mark class="kw">[a].*</mark>')
  assert.equal(highlight('<a>'), '&lt;a&gt;')
})
