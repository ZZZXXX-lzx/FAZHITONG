import { readSearchState, searchQuery } from './searchQuery.js'

export const types = { RECEIVE: '收款', PAY: '付款', DELIVER: '交付', ACCEPT: '验收', RENEW: '续约', OTHER: '其他' }
export const buckets = [
  ['OPEN', '待履约', 'pending'], ['OVERDUE', '已逾期', 'overdue'], ['TODAY', '今天到期', 'dueToday'],
  ['UPCOMING', '即将到期', 'upcoming'], ['DONE', '已完成', 'done'], ['CANCELED', '已取消', 'canceled'], ['ALL', '全部', 'total'],
]
export const actions = { CREATE: '新增节点', EDIT: '调整计划', COMPLETE: '登记完成', CANCEL: '取消节点', REOPEN: '重新打开' }
export const isFinancial = category => ['RECEIVE', 'PAY'].includes(category)
export const validAmount = value => /^[0-9]{1,14}(?:[.][0-9]{1,2})?$/.test(value) && /[1-9]/.test(value)

// API amounts are decimal strings. Keep large amounts exact through formatting.
export function yuan(amount) {
  if (amount == null || amount === '') return ''
  const [integer, decimal = ''] = String(amount).split('.')
  return '¥' + integer.replace(/\B(?=(\d{3})+(?!\d))/g, ',') + '.' + decimal.padEnd(2, '0')
}

export function dueLabel(item) {
  if (item.status === 'DONE') return '已完成'
  if (item.status === 'CANCELED') return '已取消'
  if (item.daysLeft < 0) return '已逾期 ' + -item.daysLeft + ' 天'
  if (item.daysLeft === 0) return '今天到期'
  return item.daysLeft <= item.remindDays ? item.daysLeft + ' 天后到期' : '待履约'
}

const fields = { bucket: buckets.map(row => row[0]), category: Object.keys(types), keyword: null, assignee: null, fromDate: null, toDate: null }
export function readBoard(query) {
  const { filters, page } = readSearchState(query, fields)
  for (const key of ['fromDate', 'toDate']) {
    const day = filters[key]
    if (!day) continue
    const stamp = Date.parse(day)
    if (!/^[1-9]\d{3}-\d\d-\d\d$/.test(day) || !Number.isFinite(stamp) || new Date(stamp).toISOString().slice(0, 10) !== day) {
      delete filters[key]
    }
  }
  return { filters: { bucket: 'ALL', ...filters }, page }
}

export function boardQuery(filters, page) {
  const query = searchQuery(filters, page, fields)
  if (query.bucket === 'ALL') delete query.bucket
  return query
}
export function returnToBoard(query) {
  const { filters, page } = readBoard(query)
  return { name: 'Obligations', query: boardQuery(filters, page) }
}
