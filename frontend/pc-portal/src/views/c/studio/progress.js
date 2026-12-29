import { questionDone } from './workflow.js'
export const checks = [
  '核对最终处理结果与交付记录',
  '清点原始材料，记录返还或保管位置',
  '复核后续期限和未完成事项的交接',
  '确认费用结算与票据情况',
  '核对报告版本及敏感信息',
  '确认加密档案和原件的备份位置',
]
export function dayKey(date = new Date()) {
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, '0'),
    String(date.getDate()).padStart(2, '0'),
  ].join('-')
}
export function status(t) {
  if (t.done) return t.reviewKey ? (t.approved ? '复核通过' : '待复核') : '已完成'
  return t.records?.at(-1)?.action === '退回补查' ? '已退回' : '待办理'
}
export function finished(t) {
  return !!t.done && (!t.reviewKey || t.approved === true)
}
export function deadline(t, day) {
  if (finished(t)) return ''
  if (!t.due) return '未定期限'
  const parse = (d) =>
    /^\d{4}-\d\d-\d\d$/.test(d) &&
    Number.isFinite(Date.parse(d)) &&
    new Date(d).toISOString().slice(0, 10) === d
      ? Date.parse(d)
      : NaN
  const diff = (parse(t.due) - parse(day)) / 86400000
  if (!Number.isFinite(diff)) return '日期待核'
  return diff < 0 ? '已逾期' : diff === 0 ? '今日到期' : diff <= 3 ? '三天内到期' : '未到期'
}
export function reminders(tasks, day) {
  return tasks
    .filter((t) => ['已逾期', '今日到期', '三天内到期'].includes(deadline(t, day)))
    .sort((a, b) => a.due.localeCompare(b.due))
}
function record(t, action, actor, note) {
  t.records ??= []
  t.records.push({ at: new Date().toISOString(), action, actor: actor.trim() || '未署名', note: note.trim() })
}
export function toggleDone(t, done, actor = '', note = '') {
  if (!!t.done === done) return
  t.done = done
  t.approved = false
  record(t, done ? (t.reviewKey ? '提交复核' : '完成') : '重新办理', actor, note)
}
export function decide(t, pass, actor, note) {
  if (!t.reviewKey || !t.done || t.approved || !actor.trim() || !note.trim()) return false
  t.approved = pass
  t.done = pass
  record(t, pass ? '复核通过' : '退回补查', actor, note)
  return true
}
export function updateTask(t, actor, note, due, owner) {
  if (!actor.trim() || !note.trim() || finished(t)) return false
  const changes = []
  if (t.due !== due) changes.push('期限 ' + (t.due || '未定') + ' → ' + (due || '未定'))
  if (owner.trim() && t.owner !== owner.trim()) changes.push('负责人 ' + t.owner + ' → ' + owner.trim())
  t.due = due
  t.owner = owner.trim() || t.owner
  record(t, '处理记录', actor, [...changes, note].join(' · '))
  return true
}
export function taskLines(t) {
  return [
    [status(t), t.task, t.owner, t.due || '未定期限', t.reviewBasis].filter(Boolean).join('　'),
    ...(t.records || []).map((r) => [new Date(r.at).toLocaleString(), r.action, r.actor, r.note].join('　')),
  ]
}
export function metrics(s, outline) {
  const reviews = s.tasks.filter((t) => t.reviewKey)
  return [
    ['任务办结', s.tasks.filter(finished).length, s.tasks.length],
    ['补查复核', reviews.filter(finished).length, reviews.length],
    ['原件核对', s.files.filter((f) => f.verified === true).length, s.files.length],
    ['庭审准备', outline.filter((q) => questionDone(s, q)).length, outline.length],
    ['结案清单', checks.filter((c) => s.closing?.includes(c)).length, checks.length],
  ]
}
export function pending(s, outline) {
  return metrics(s, outline)
    .filter(([label, n, total]) => label !== '补查复核' && n < total)
    .map(([label, n, total]) => label + '尚余 ' + (total - n) + ' 项')
}
export function closeText(s, outline, day) {
  return [
    '◆ 办理进度与结案核对　' + day,
    ...metrics(s, outline).map(([name, n, total]) => name + '　' + n + ' / ' + total),
    ...pending(s, outline),
    '◆ 任务与复核记录',
    ...s.tasks.flatMap((t) => taskLines(t)),
    '◆ 结案归档清单',
    ...checks.map((c) => (s.closing?.includes(c) ? '已确认　' : '待确认　') + c),
    '归档说明　' + (s.closingNotes || '待填写'),
    '仅记录当前工作台的人工核查情况，不改变案件状态。',
  ].join('\n')
}
export function differenceText(base, target, parts) {
  return [
    '基准　' + base,
    '目标　' + target,
    '◆ 逐行差异（修改按删除和新增分别列示）',
    ...parts
      .filter((p) => p.added || p.removed)
      .flatMap((p) =>
        p.value
          .replace(/\n$/, '')
          .split('\n')
          .map((line) => (p.added ? '＋ 新增　' : '－ 删除　') + line),
      ),
  ].join('\n')
}
export function validProgress(s) {
  return (
    (s.closing == null || (Array.isArray(s.closing) && s.closing.every((x) => checks.includes(x)))) &&
    (s.closingNotes == null || typeof s.closingNotes === 'string') &&
    s.tasks.every(
      (t) =>
        (t.approved == null || typeof t.approved === 'boolean') &&
        (t.records == null ||
          (Array.isArray(t.records) &&
            t.records.every(
              (r) => r && ['at', 'actor', 'action', 'note'].every((key) => typeof r[key] === 'string'),
            ))),
    )
  )
}
