export const fields = {
  cause_name: '案由',
  court_name: '法院',
  case_year: '年份',
  keywords: '关键词',
  source: '来源',
  abstract: '摘要',
  focus_points: '争议焦点',
  full_text: '正文',
  judgment_result: '裁判结果',
}
export const labels = { CHANGED: '收录内容已更新', REMOVED: '案例暂不可用', RESTORED: '案例已恢复' }
export const date = (value) => String(value).replace('T', ' ').slice(0, 19)

export function changes(event) {
  if (event.kind !== 'CHANGED') return ''
  return (
    (event.changedFields || '')
      .split(',')
      .filter((key) => Object.hasOwn(fields, key))
      .map((key) => fields[key])
      .join('、') || '无字段明细'
  )
}

export function filterEvents(list, { kind, field, from, to, only }) {
  return list.filter((e) => {
    const day = date(e.foundAt).slice(0, 10)
    return (
      (!kind || e.kind === kind) &&
      (!field || (e.changedFields || '').split(',').includes(field)) &&
      (!from || day >= from) &&
      (!to || day <= to) &&
      (!only || !Number(e.isRead))
    )
  })
}

export function changesCsv(list) {
  const rows = list.map((e) => [
    date(e.foundAt),
    '#' + e.caseId,
    labels[e.kind],
    changes(e),
    Number(e.isRead) ? '已读' : '未读',
  ])
  const cell = (v) =>
    '"' +
    String(v)
      .replace(/^(?=\s*[=+@-])/, "'")
      .replaceAll('"', '""') +
    '"'
  return (
    '\uFEFF检查时间,案例编号,变动类型,变动字段,状态\r\n' +
    rows.map((row) => row.map(cell).join(',')).join('\r\n')
  )
}
