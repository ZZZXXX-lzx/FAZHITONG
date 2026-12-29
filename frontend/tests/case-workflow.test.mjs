import test from 'node:test'
import assert from 'node:assert/strict'
import { analyze, analysisText } from '../pc-portal/src/views/c/studio/analysis.js'
import {
  relation,
  setRelation,
  generateTasks,
  markQuestion,
  questionDone,
  validWorkflow,
} from '../pc-portal/src/views/c/studio/workflow.js'

const sample = () => ({
  scene: '借款追讨',
  facts: '',
  files: [
    { name: '回单', text: '2025年5月3日已转账1万元。', verified: true },
    { name: '回单', text: '2025年5月4日未收到转账8000元。' },
  ],
  tasks: [],
})
test('手工关联跟随材料，场景隔离，排除后能恢复', () => {
  const s = sample(),
    f = s.files[0]
  setRelation(f, s.scene, '还款情况', 'include')
  setRelation(f, s.scene, '实际交付', 'exclude')
  s.files.reverse()
  let a = analyze(s)
  assert.equal(a.issues[2].links[0].index, 1)
  assert.equal(a.issues[2].reason, '仅人工关联，正文待核')
  assert.equal(a.issues[1].links.length, 1)
  assert.equal(relation(f, '其他', '实际交付'), 'auto')
  setRelation(f, s.scene, '实际交付', 'auto')
  assert.equal(analyze(s).issues[1].links.length, 2)
  assert.match(analysisText(s), /人工关联/)
})
test('跨来源比对日期金额和否定，同金额按单位归一', () => {
  const s = sample()
  const diff = () => analyze(s).risks.filter((r) => r.name.startsWith('跨来源差异'))
  assert.equal(diff().length, 3)
  assert.ok(diff().every((r) => r.basis.includes('证据 1') && r.basis.includes('证据 2')))
  s.files[1].text = '2025/5/3已转账10,000元。'
  assert.equal(diff().length, 0)
})
test('同一来源不同流水、计划事项及不同动作不自动判为冲突', () => {
  const s = sample()
  s.files[0].text += '2025年5月6日已转账123元。'
  s.files[1].text = '计划转账500元。已还款400元。'
  assert.ok(!analyze(s).risks.some((r) => r.name.startsWith('跨来源差异')))
})
test('补查任务保留原始依据、完成状态，同名卷宗重排不重复生成', () => {
  const s = sample()
  let n = 0
  const add = () => generateTasks(s, analyze(s), '甲', '2026-12-01', () => String(++n))
  assert.equal(add(), analyze(s).risks.length)
  s.tasks[0].done = true
  assert.equal(add(), 0)
  s.files.reverse()
  assert.equal(add(), 0)
  assert.equal(s.tasks[0].done, true)
  assert.ok(s.tasks.every((t) => t.reviewBasis && t.owner === '甲'))
  s.files[0].text = '已转账2万元。'
  assert.ok(add() > 0)
})
test('庭审完成按问题正文对应，提纲改变不会继承旧状态', () => {
  const s = sample()
  const step = analyze(s).outline[3]
  markQuestion(s, step, true)
  assert.match(analysisText(s), /已完成/)
  s.files = []
  assert.equal(questionDone(s, analyze(s).outline[3]), false)
  markQuestion(s, step, false)
  assert.equal(questionDone(s, step), false)
})
test('兼容空白旧档案，拒绝异常版本、状态与关联', () => {
  const s = sample()
  assert.equal(validWorkflow(s), true)
  assert.equal(validWorkflow({ ...s, versions: [{ body: 1 }] }), false)
  assert.equal(validWorkflow({ ...s, completedQuestions: [false] }), false)
  assert.equal(validWorkflow({ ...s, files: [{ relations: { test: 'delete' } }] }), false)
})
