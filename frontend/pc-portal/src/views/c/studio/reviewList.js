import { reviewBasis } from './fieldReview.js'

export function reviewNote(item) {
  return '【待核对】' + item.label + ' · ' + item.reason + '\n' + reviewBasis(item.rows)
}

// Match complete lines so an edited amount cannot match a prefix of a new note.
export function reviewList(checks, text) {
  const body = text.replace(/\r\n?/g, '\n')
  const current = new Set()
  const items = checks.map(item => {
    const note = reviewNote(item)
    let offset = -1
    while ((offset = body.indexOf(note, offset + 1)) !== -1) {
      if ((offset === 0 || body[offset-1] === '\n') &&
          (offset + note.length === body.length || body[offset+note.length] === '\n')) current.add(offset)
    }
    return { ...item, note, recorded: ('\n'+body+'\n').includes('\n'+note+'\n') }
  })
  const previous = [...body.matchAll(/^【待核对】([^\n]+?) · (?:数值不同|仅一版识别到|同一来源有多个值)$/gm)]
    .filter(hit => !current.has(hit.index)).map(hit => ({label:hit[1],start:hit.index,end:hit.index+hit[0].length}))
  return { items, previous }
}

export function reviewCsv(items, truncated) {
  const rows = [['字段','差异原因','意见状态','版本','识别值','原文片段','核对范围']]
  for (const item of items) {
    for (const row of item.rows) {
      rows.push([item.label,item.reason,item.recorded ? '已记入' : '未记入',
        row.source,row.value,row.quote,truncated ? '存在截断，请拆分复查' : '当前两版'])
    }
  }
  function cell(value) {
    const text = String(value).replace(/[\x00-\x1f]/g,' ')
    const prefix = /^\s*[=+@\-＝＋＠－]/u.test(text) ? "'" : ''
    return '"' + prefix + text.replace(/"/g,'""') + '"'
  }
  return '\ufeff' + rows.map(row => row.map(cell).join(',')).join('\r\n')
}
