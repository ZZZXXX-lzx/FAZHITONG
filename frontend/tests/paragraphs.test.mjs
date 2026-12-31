import test from 'node:test'
import assert from 'node:assert/strict'
import { paragraphs, anchor, paragraphIssue } from '../pc-portal/src/views/c/studio/paragraphs.js'
import { trackedIssues } from '../pc-portal/src/views/c/studio/team.js'

test('换行符与空行不改变段号，保留段落内缩进和长句', () => {
  const first = '第一段'.repeat(500)
  for (const sep of ['\r', '\r\n', '\n']) {
    assert.deepEqual(paragraphs(['', first, '　', '  正文', ''].join(sep)), [first, '  正文'])
  }
})
test('意见保留段号和材料编号，拒绝换行和不完整标记', () => {
  assert.deepEqual(anchor(paragraphIssue(33, 21, '请确认')), { id: 33, number: 21 })
  for (const line of ['普通意见', '【材料 #0 · 第1段】文本', '【材料 #1 · 第2段】', '【材料 #1 · 第50001段】文本']) {
    assert.equal(anchor(line), null)
  }
  for (const note of ['  ', '两\n条', '两\r条']) assert.throws(() => paragraphIssue(1, 1, note))
})
test('段落批注和普通意见共享去重与数量限制', () => {
  const lines = Array.from({ length: 12 }, (_, i) => paragraphIssue(1, i + 1, '核对'))
  assert.equal(trackedIssues(lines.join('\n')).length, 12)
  assert.throws(() => trackedIssues([...lines, '普通意见'].join('\n')), /最多/)
  assert.throws(() => trackedIssues([lines[0], lines[0]].join('\n')), /重复/)
})
