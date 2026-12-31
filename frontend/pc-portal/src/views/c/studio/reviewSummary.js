import { anchor } from './paragraphs.js'

export const states = { OPEN: '待答复', ANSWERED: '待确认', RESOLVED: '已确认' }

export async function collectReviews(snapshot, fetchPage) {
  const rows = []
  for (const resolved of [false, true]) {
    if (resolved && !snapshot.counts.resolved) continue
    for (let page = 1; ; page++) {
      const result = !resolved && page === 1 ? snapshot : await fetchPage(page, resolved)
      if (result.revision !== snapshot.revision) throw Error('任务版本已变化，请刷新看板后重试')
      rows.push(...result.items)
      if (!result.more) break
      if (!result.items.length) throw Error('意见分页异常，请刷新后重试')
    }
  }
  const { unanswered, answered, resolved } = snapshot.counts
  if (rows.length !== unanswered + answered + resolved || new Set(rows.map(r => r.id)).size !== rows.length)
    throw Error('意见数量不一致，请刷新后重试')
  return rows.map(row => ({ ...row, location: anchor(row.question) }))
}

export function summaryText(task, rows, filter) {
  return ['任务 #' + task.id + ' · ' + task.title + ' · 版本 ' + task.revision,
    filter + ' · 共 ' + rows.length + ' 条', ...rows.flatMap(r => [
      '', '意见 #' + r.id + ' · ' + states[r.state] + ' · ' + r.updatedAt, r.question,
      r.reply && '经办答复　' + r.reply, r.feedback && '复核反馈　' + r.feedback,
    ].filter(v => typeof v === 'string'))].join('\n')
}
