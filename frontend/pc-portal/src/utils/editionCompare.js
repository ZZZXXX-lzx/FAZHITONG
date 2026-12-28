import { diffChars } from 'diff'
import { articleKey } from './regulation.js'

// Number alignment is deliberately literal. A renumbered provision may have different subject matter.
export function alignEditions(left, right) {
  const a = left?.articles || [], b = right?.articles || []
  if (!a.length || !b.length) {
    if (a.length || b.length || !left?.content || !right?.content) return null
    return [{ number: '正文', key: 'text', before: left.content, after: right.content, changed: left.content !== right.content }]
  }
  const byKey = new Map()
  const positions = { before: new Map(), after: new Map() }
  for (const [name, entries] of [['before', a], ['after', b]]) {
    for (const item of entries) {
      const key = articleKey(item.articleNo)
      if (!key || !item.content) return null
      const row = byKey.get(key) || { key, number: item.articleNo }
      if (row[name] !== undefined) return null
      row[name] = item.content
      // Only point to verbatim text that occurs once in both documents.
      const index = positions[name]
      index.set(item.content, index.has(item.content) ? null : item.articleNo)
      byKey.set(key, row)
    }
  }
  const rows = [...byKey.values()]
  for (const row of rows) {
    row.changed = row.before !== row.after
    if (!row.changed) continue
    for (const side of ['before', 'after']) {
      const text = row[side]
      if (text && positions.before.get(text) && positions.after.get(text)) {
        row.sameText ||= {}
        row.sameText[side] = positions[side === 'before' ? 'after' : 'before'].get(text)
      }
    }
  }
  return rows.sort((x, y) => {
    const [a, b = 0] = x.key.split('-').map(Number)
    const [c, d = 0] = y.key.split('-').map(Number)
    return a - c || b - d
  })
}

export function compareText({ before, after }) {
  const plain = () => ({ before: [{ value: before || '' }], after: [{ value: after || '' }] })
  if (!before || !after || before === after || before.length + after.length > 3600) return plain()
  const parts = diffChars(before, after, { maxEditLength: 500, timeout: 22 })
  if (!parts) return plain()
  return { before: parts.filter(x => !x.added), after: parts.filter(x => !x.removed) }
}

export function filterComparison(rows, text, changedOnly) {
  const query = text.trim()
  const key = articleKey(query)
  return rows.filter(r => {
    if (changedOnly && !r.changed) return false
    if (key) return r.key === key
    return !query || r.number.includes(query) || r.before?.includes(query) || r.after?.includes(query)
  })
}
