import { diffChars, diffLines } from 'diff'

export const statuses = {
  DRAFT: '草稿', PENDING_SIGN: '待签署', SIGNED: '已签署', ARCHIVED: '已归档', VOID: '已作废',
}
export const dimensions = {
  GENERAL: '通用审查', LABOR: '劳动用工', SALE: '买卖交易', LEASE: '租赁合同', EQUITY: '股权协议',
}
export const statusColor = {
  DRAFT: 'info', PENDING_SIGN: 'warning', SIGNED: 'success', ARCHIVED: 'primary', VOID: 'danger',
}

export function expiresIn(days) {
  if (!Number.isInteger(days)) return ''
  if (days < 0) return '已到期'
  if (days === 0) return '今天到期'
  if (days <= 30) return days + ' 天后到期'
  return ''
}

export function dateTime(time) {
  return time ? String(time).replace('T', ' ').slice(0, 16) : '—'
}

// A quote from a generated report is only a navigation target when it occurs exactly once.
// Textarea values use LF. Resolve the display offsets back to the untouched contract.
export const quoteLines = text => text.replace(/\r\n?/g, '\n')

function originalOffset(text, offset) {
  for (let cr = text.indexOf('\r\n'); cr >= 0 && cr < offset; cr = text.indexOf('\r\n', cr + 2)) offset++
  return offset
}

export function locateQuote(text, value) {
  const quote = quoteLines(value?.trim() || '')
  if (!quote || !text) return null
  const normalized = quoteLines(text)
  const index = normalized.indexOf(quote)
  if (index < 0 || normalized.indexOf(quote, index + 1) !== -1) return null
  const start = originalOffset(text, index), end = originalOffset(text, index + quote.length)
  return { before: text.slice(0, start), quote: text.slice(start, end), after: text.slice(end) }
}

export function compareText(before, after) {
  // Bound work when a long document was completely replaced. All modes preserve the original text.
  const chars = diffChars(before, after, { maxEditLength: 1100, timeout: 80 })
  if (chars) return { mode: 'char', parts: chars }
  const lines = diffLines(before, after, { maxEditLength: 1200, timeout: 80 })
  if (lines) return { mode: 'line', parts: lines }
  return { mode: 'full', parts: [{ removed: true, value: before }, { added: true, value: after }] }
}
