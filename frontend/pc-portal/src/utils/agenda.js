export const sources = {
  EVENT: '个人安排', BOARD: '团队任务', TASK: '律师待办', OBLIGATION: '合同履约', CONTRACT: '合同到期', IP: '知识产权到期',
}
export const weekdays = ['一', '二', '三', '四', '五', '六', '日']
const dateMs = 86400000
const validId = id => typeof id === 'string' && /^[1-9]\d*$/.test(id) && Number.isSafeInteger(Number(id))
const validMonth = month => typeof month === 'string' && /^[1-9]\d{3}-(0[1-9]|1[0-2])$/.test(month)
const toDate = date => new Date(date + 'T00:00:00Z')
const iso = date => new Date(date).toISOString().slice(0, 10)

export function dayLabel(day) {
  if (!day) return '未定日期'
  const date = toDate(day)
  return (date.getUTCMonth() + 1) + '月' + date.getUTCDate() + '日 周' + weekdays[(date.getUTCDay() + 6) % 7]
}

export function monthLabel(month) {
  return month.slice(0, 4) + '年' + Number(month.slice(5)) + '月'
}

export function shiftMonth(month, offset) {
  const date = toDate(month + '-01')
  date.setUTCMonth(date.getUTCMonth() + offset)
  if (date.getUTCFullYear() < 1000 || date.getUTCFullYear() > 9999) return null
  return iso(date).slice(0, 7)
}

export function monthCells(month, days = []) {
  const start = toDate(month + '-01')
  const pad = (start.getUTCDay() + 6) % 7
  const end = new Date(start)
  end.setUTCMonth(end.getUTCMonth() + 1, 0)
  const counts = new Map()
  for (const { date, kind, count } of days) {
    const cell = counts.get(date) || { total: 0, kinds: [] }
    cell.total += count
    cell.kinds.push(kind)
    counts.set(date, cell)
  }
  return Array.from({ length: Math.ceil((end.getUTCDate() + pad) / 7) * 7 }, (_, index) => {
    const value = start.getTime() + (index - pad) * dateMs
    const date = iso(value)
    if (!date.startsWith(month + '-')) return null
    return { date, number: index - pad + 1, total: 0, kinds: [], ...counts.get(date) }
  })
}

export function kindsFor(role, context = {}) {
  const result = ['ALL', 'EVENT']
  if (!context.caseId && !context.contractId) result.push('BOARD')
  if (!context.contractId && ['LAWYER', 'ADMIN'].includes(role)) result.push('TASK')
  if (!context.caseId && ['ENTERPRISE', 'ADMIN'].includes(role)) {
    result.push('OBLIGATION', 'CONTRACT')
    if (!context.contractId) result.push('IP')
  }
  return result
}

export function agendaViews(kinds, kind) {
  const active = key => kinds.includes(key) && (kind === 'ALL' || kind === key)
  const views = ['MONTH', 'WEEK']
  if (active('BOARD') || active('TASK') || active('OBLIGATION')) views.push('OVERDUE')
  if (active('BOARD') || active('TASK')) views.push('UNDATED')
  return views
}

export function readAgenda(query, role, today) {
  const filters = { month: validMonth(query.month) ? query.month : today.slice(0, 7) }
  for (const key of ['caseId', 'contractId']) {
    if (query[key] === undefined) continue
    if (!validId(query[key])) return null
    filters[key] = Number(query[key])
  }
  if (filters.caseId && filters.contractId) return null
  const kinds = kindsFor(role, filters)
  if ((filters.caseId && !kinds.includes('TASK')) || (filters.contractId && !kinds.includes('CONTRACT'))) return null
  filters.kind = kinds.includes(query.kind) ? query.kind : 'ALL'
  const views = agendaViews(kinds, filters.kind)
  if (typeof query.day === 'string' && /^\d{4}-\d\d-\d\d$/.test(query.day) && query.day.startsWith(filters.month)
      && !isNaN(toDate(query.day)) && iso(toDate(query.day)) === query.day) {
    filters.view = 'DAY'
    filters.day = query.day
  } else {
    filters.view = (!query.kind || filters.kind === query.kind) && views.includes(query.view) ? query.view : 'MONTH'
  }
  if (query.itemId !== undefined) {
    if (filters.view !== 'DAY' || filters.kind === 'ALL' || !validId(query.itemId)) return null
    filters.itemId = Number(query.itemId)
  }
  return { filters, page: validId(query.page) && Number(query.page) <= 2147483647 ? Number(query.page) : 1 }
}

// Only calendar navigation goes into URLs. Never carry titles, notes, keywords or arbitrary redirect addresses.
export function agendaQuery(filters, page = 1) {
  const query = { month: filters.month }
  if (filters.view === 'DAY') query.day = filters.day
  else if (filters.view && filters.view !== 'MONTH') query.view = filters.view
  if (filters.kind && filters.kind !== 'ALL') query.kind = filters.kind
  if (filters.itemId && filters.view === 'DAY' && filters.kind !== 'ALL') query.itemId = String(filters.itemId)
  if (filters.caseId) query.caseId = String(filters.caseId)
  if (filters.contractId) query.contractId = String(filters.contractId)
  if (page > 1) query.page = String(page)
  return query
}

export function agendaLink(row, returnQuery) {
  const query = { ...returnQuery, from: 'agenda' }
  if (row.kind === 'BOARD') return { name: 'Studio', query: { ...query, tab: 'board', task: String(row.id) } }
  if (row.caseId) return { name: 'CaseWorkspace', params: { id: row.caseId }, query }
  if (row.contractId) {
    if (row.kind === 'OBLIGATION') query.plan = String(row.id)
    return { name: 'ContractDetail', params: { id: row.contractId }, query }
  }
  if (row.kind === 'IP') return { name: 'EnterpriseIp', query: { ...query, recordId: String(row.id) } }
  return null
}

export function backToAgenda(query) {
  const state = validMonth(query.month) && readAgenda(query, 'ADMIN', query.month + '-01')
  return { name: 'Agenda', query: state ? agendaQuery(state.filters, state.page) : {} }
}
