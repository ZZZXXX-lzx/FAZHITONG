export const stages = {
  OFFERED: '待接收',
  ACTIVE: '办理中',
  REVIEW: '待复核',
  RETURNED: '已退回',
  DONE: '已办结',
  DECLINED: '已拒收',
  CANCELLED: '已撤回',
}
export const actions = {
  CREATE: '创建任务',
  ACCEPT: '接收任务',
  DECLINE: '拒收',
  SUBMIT: '提交复核',
  APPROVE: '复核通过',
  RETURN: '退回补查',
  REPLY: '回复复核意见',
  RESOLVE: '确认复核意见',
  REVISE: '再次退回意见',
  EFFORT: '登记工时',
  VOID_EFFORT: '作废工时',
  CANCEL: '撤回任务',
  REOPEN: '重新办理',
  NOTE: '记录进展',
  RESCHEDULE: '调整期限',
  ADD_FILE: '添加材料',
  READ_FILE: '查看材料',
  REMOVE_FILE: '移除材料',
  PERMIT: '更改授权',
  FILES: '收回材料授权',
  SEAL: '关闭任务访问',
  TRANSFER: '转交任务',
  REASSIGN: '调整分工',
}
export const audiences = { OWNER: '仅发起人', HANDLER: '经办人', REVIEWER: '复核人', BOTH: '经办人和复核人' }
export function actorId(value) {
  if (!['number', 'string'].includes(typeof value) || !/^[1-9]\d{0,15}$/.test(value)) return null
  return Number.isSafeInteger(+value) ? +value : null
}
export function isClosed(t) {
  return t.stage === 'CANCELLED' || t.stage === 'DECLINED'
}
export function permitted(t, user) {
  const me = actorId(user)
  if (!me || isClosed(t) || !Object.hasOwn(stages, t.stage)) return []
  const owner = me === t.ownerId,
    handler = me === t.handlerId,
    reviewer = me === t.reviewerId && !handler
  if (!owner && !(handler && !t.handlerSealed) && !(reviewer && !t.reviewerSealed)) return []
  const options = []
  if (t.stage === 'OFFERED' && handler) options.push('ACCEPT', 'DECLINE')
  if (['ACTIVE', 'RETURNED'].includes(t.stage) && handler) options.push('SUBMIT')
  if (t.stage === 'REVIEW' && reviewer) options.push('APPROVE', 'RETURN')
  if (t.stage !== 'DONE' && (t.stage !== 'OFFERED' || owner || (reviewer && t.issues))) options.push('NOTE')
  if (owner) {
    if (t.stage !== 'DONE') options.push('RESCHEDULE')
    else if (!t.handlerSealed && !t.reviewerSealed) options.push('REOPEN')
    options.push('CANCEL')
  }
  return options
}
export function actionName(t, key) {
  if (key === 'SUBMIT' && !t.reviewerId) return '完成任务'
  return actions[key] || key
}
export function progressText(row) {
  const total = row.total - row.closed
  return total ? Math.round((row.done * 100) / total) + '%' : '暂无有效任务'
}
export function taskDue(t, today) {
  if (isClosed(t) || t.stage === 'DONE') return ''
  if (!t.due) return '未定期限'
  const days = (Date.parse(t.due) - Date.parse(today)) / 86400000
  return days < 0 ? '已逾期' : days === 0 ? '今日到期' : days <= 3 ? '三天内到期' : ''
}
export function recipient(record) {
  const id = actorId(record.id),
    account = record.account?.trim()
  if (!id || !account || account.length > 64) throw Error('请核对账号编号和登录账号')
  return { id, account }
}
// Only form fields explicitly shown to the user may leave the local workspace.
export function assignment(form, user) {
  const handlerMember = form.delegate ? actorId(form.handlerMember) : null
  const reviewerMember = form.external ? actorId(form.reviewerMember) : null
  if (handlerMember && handlerMember === reviewerMember) throw Error('经办人和复核人必须使用不同账号')
  const handler = form.delegate && !handlerMember ? recipient(form.handler) : null
  const reviewer = form.external && !reviewerMember ? recipient(form.reviewer) : null
  if (handler?.id === user || reviewer?.id === user) throw Error('指定其他账号时请勿填写本人编号')
  if (reviewer && reviewer.id === handler?.id) throw Error('经办人和复核人必须使用不同账号')
  if (form.needsReview && !handler && !reviewer && !handlerMember && !reviewerMember)
    throw Error('补查任务须指定另一位经办人或复核人')
  const payload = {
    title: form.title.trim(),
    brief: form.brief.trim(),
    due: form.due || null,
    handler,
    reviewer,
  }
  if (handlerMember) payload.handlerMember = handlerMember
  if (reviewerMember) payload.reviewerMember = reviewerMember
  if (form.caseId) payload.caseId = form.caseId
  else payload.caseName = form.caseName.trim()
  if (!(payload.caseId || payload.caseName) || !payload.title) throw Error('请填写案件名称和任务标题')
  if (payload.caseName?.length > 120 || payload.title.length > 300 || payload.brief.length > 10000) {
    throw Error('内容过长，请精简后再提交')
  }
  return payload
}
export function messageOf(e, fallback) {
  return e.response?.data?.msg || (e.isAxiosError ? fallback : e.message || fallback)
}

// Count one outstanding step per task. A submitted task belongs to the reviewer until returned.
export function nextActor(task) {
  if (task.stage === 'REVIEW') return task.reviewerId
  return ['OFFERED', 'ACTIVE', 'RETURNED'].includes(task.stage) ? task.handlerId : null
}
export function caseProgress({ items, today }) {
  const people = new Map()
  const totals = {
    total: items.length,
    done: 0,
    closed: 0,
    late: 0,
    today: 0,
    undated: 0,
    pending: 0,
  }
  for (const t of items) {
    if (isClosed(t)) {
      totals.closed++
      continue
    }
    if (t.stage === 'DONE') {
      totals.done++
      continue
    }
    const id = nextActor(t)
    if (!id) throw Error('任务状态有变化，请刷新看板')
    const person = people.get(id) || { id, handle: 0, review: 0, overdue: 0, earliest: null }
    if (t.stage === 'REVIEW') person.review++
    else person.handle++
    totals.pending++
    if (!t.due) totals.undated++
    else {
      if (t.due < today) {
        person.overdue++
        totals.late++
      }
      if (t.due === today) totals.today++
      if (!person.earliest || person.earliest > t.due) person.earliest = t.due
    }
    people.set(id, person)
  }
  const workloads = [...people.values()].sort(
    (a, b) => b.overdue - a.overdue || (a.earliest || 'z').localeCompare(b.earliest || 'z') || a.id - b.id,
  )
  return { ...totals, workloads, percent: progressText(totals) }
}
