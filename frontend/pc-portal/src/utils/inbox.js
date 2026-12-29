import { agendaQuery, kindsFor } from './agenda.js'

export const noticeKinds = {
  BIZ_TEAM: '团队成员', BIZ_TASK: '办案任务', BIZ_TASK_DUE: '任务期限', BIZ_TASK_CLOSED: '任务访问结束',
  BIZ_CASE_UPDATE: '单篇变动', BIZ_CASE_MATCH: '案例追踪', BIZ_LAW: '法规变动', BIZ_STUDIO: '协作审批', BIZ_STUDIO_CLOSED: '协作撤回',
  BIZ_CONSULT: '咨询答复', BIZ_ENTRUST: '委托进度', BIZ_RECEIVED: '收到的委托',
  BIZ_LAWYER: '律师审核', BIZ_ENTERPRISE: '企业审核', BIZ_AID: '法律援助',
  BIZ_FEEDBACK: '意见反馈', SYSTEM: '系统通知',
}
export const readFilters = { all: '全部', unread: '未读', read: '已读' }
export const windows = { OPEN: '全部提醒', OVERDUE: '已逾期', TODAY: '今天', UPCOMING: '即将到来', LATER: '已延后' }

export function noticeLabel(item) {
  const known = Object.hasOwn(noticeKinds, item.type)
  const label = known ? noticeKinds[item.type] : '站内消息'
  return known && detailLink(item) ? label + ' #' + item.refId : label
}

export function windowsFor(role) {
  const kinds = kindsFor(role)
  if (kinds.includes('BOARD') || kinds.includes('TASK') || kinds.includes('OBLIGATION')) return windows
  return { OPEN: windows.OPEN, TODAY: windows.TODAY, UPCOMING: windows.UPCOMING, LATER: windows.LATER }
}

export function typesFor(role) {
  return Object.entries(noticeKinds).filter(([key]) => {
    if (role === 'ADMIN') return true
    if (key === 'BIZ_LAWYER' || key === 'BIZ_RECEIVED') return role === 'LAWYER'
    return key !== 'BIZ_ENTERPRISE' || role === 'ENTERPRISE'
  })
}

export function inboxState(q, role) {
  const reminders = q.tab === 'reminders'
  const page = typeof q.page === 'string' && /^[1-9]\d*$/.test(q.page) && +q.page <= 2147483647 ? +q.page : 1
  if (reminders) {
    const validSource = !q.kind || kindsFor(role).includes(q.kind)
    const view = validSource && typeof q.view === 'string' && Object.hasOwn(windowsFor(role), q.view) ? q.view : 'OPEN'
    return { reminders, page, kind: kindsFor(role).includes(q.kind) ? q.kind : 'ALL', view }
  }
  const status = typeof q.status === 'string' && Object.hasOwn(readFilters, q.status) ? q.status : 'all'
  const type = typesFor(role).some(([key]) => key === q.type) ? q.type : ''
  return { reminders, page, status, type }
}

export function inboxQuery(state, page = 1) {
  const q = {}
  if (state.reminders) {
    q.tab = 'reminders'
    if (state.kind !== 'ALL') q.kind = state.kind
    if (state.view !== 'OPEN') q.view = state.view
  } else {
    if (state.type) q.type = state.type
    if (state.status !== 'all') q.status = state.status
  }
  if (page > 1) q.page = String(page)
  return q
}

export function reminderLink(row, state) {
  return { name: 'Agenda', state: { reminderReturn: inboxQuery(state, state.page) }, query: agendaQuery({ view: 'DAY', month: row.itemDate.slice(0, 7),
    day: row.itemDate, kind: row.kind, itemId: row.id }) }
}

export function backToReminders(saved, role) {
  const state = inboxState({ ...saved, tab: 'reminders' }, role)
  return { name: 'Notifications', query: inboxQuery(state, state.page) }
}

export function afterDays(date, days) {
  const instant = Date.parse(date + 'T00:00:00Z')
  return new Date(instant + days * 86400000).toISOString().slice(0, 10)
}

export function laterOptions(today, date) {
  if (!date || !today || date <= today) return []
  const options = new Map()
  for (const [label, days] of [['明天', 1], ['三天后', 3], ['一周后', 7]]) {
    const when = afterDays(today, days)
    if (when < date) options.set(when, label)
  }
  options.set(date, '事项当天')
  return [...options.entries()]
}

export function snoozeChange(row, date) {
  return { id: row.id, kind: row.kind, revision: row.revision, itemDate: row.itemDate,
    previous: row.remindOn || null, remindOn: date || null }
}

export function detailLink(message) {
  if (!['number', 'string'].includes(typeof message.refId)) return null
  const record = String(message.refId)
  if (!/^[1-9]\d*$/.test(record) || !Number.isSafeInteger(+record)) return null
  switch (message.type) {
    case 'BIZ_CASE_UPDATE': return { to: { path: '/case-follow', query: { follow: record } }, label: '查看案例变动' }
    case 'BIZ_CASE_MATCH': return { to: { path: '/case-watch', query: { watch: record } }, label: '查看新增案例' }
    case 'BIZ_LAW': return { to: { path: '/studio', query: { tab: 'laws', watch: record } }, label: '查看订阅变化' }
    case 'BIZ_TEAM': return { to: { path: '/studio', query: { tab: 'board', panel: 'members', member: record } }, label: '查看团队成员' }
    case 'BIZ_TASK':
    case 'BIZ_TASK_DUE': return { to: { path: '/studio', query: { tab: 'board', task: record } }, label: '查看办案任务' }
    case 'BIZ_STUDIO': return { to: { path: '/studio', query: { tab: 'team', ref: record } }, label: '查看协作进度' }
    case 'BIZ_CONSULT': return { to: '/consultation', label: '我的咨询' }
    case 'BIZ_AID': return { to: '/legal-aid', label: '法律援助' }
    case 'BIZ_FEEDBACK': return { to: { path: '/feedback', query: { record }, hash: '#history' }, label: '意见反馈' }
    case 'BIZ_LAWYER': return { to: '/lawyer/profile', label: '查看律师资料' }
    case 'BIZ_ENTERPRISE': return { to: '/enterprise#company-profile', label: '查看企业资料' }
    case 'BIZ_ENTRUST': return { to: { path: '/entrustments', query: { record } }, label: '查看委托进度' }
    case 'BIZ_RECEIVED': return { to: { path: '/lawyer/entrustments', query: { record } }, label: '进入委托' }
    default: return null
  }
}

export function dateText(value) {
  return value ? value.replace('T', ' ').slice(0, 16) : '—'
}
