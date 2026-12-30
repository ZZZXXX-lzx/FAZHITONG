// Keep the original five positions so existing browser subscriptions can be read.
export function lawStamp(rows) {
  return JSON.stringify(rows.map(r => [
    r.id, r.revision, r.status, r.effectiveDate, r.publishDate, r.sourceState, r.editionLabel,
  ]).sort((a, b) => Number(a[0]) - Number(b[0])))
}

export function lawChanges(before, after) {
  const parse = value => {
    const rows = JSON.parse(value)
    if (!Array.isArray(rows) || !rows.length || rows.some(r => !Array.isArray(r) || !r[0] || r.length < 5))
      throw Error('版本记录不完整')
    return new Map(rows.map(r => [String(r[0]), r]))
  }
  const previous = parse(before)
  const next = parse(after)
  const messages = []
  const edition = r => (r[4] || '公布日待核') + ' 版（编号 ' + r[0] + '）'
  const labels = ['', '修订序号', '库内状态', '施行日', '公布日', '来源状态', '版本标记']
  const states = new Map(Object.entries({ ok: '已收录', pending: '等待核查', changed: '来源变动', review: '待复核', retired: '已撤下' }))
  const display = (i, v) => (i === 5 && states.get(v)) || v || '未标注'
  for (const [id, row] of next) {
    const old = previous.get(id)
    if (!old) {
      messages.push('新增收录 ' + edition(row) + '，施行日 ' + display(3, row[3]))
      continue
    }
    for (let i = 1; i < labels.length; i++) {
      if (i >= old.length && !(i === 5 && states.has(row[i]) && row[i] !== 'ok') && !(i === 6 && /废止|失效|变更/.test(row[i] || ''))) continue
      if (old[i] !== row[i]) messages.push(edition(row) + ' · ' + labels[i] + ' ' + display(i, old[i]) + ' → ' + display(i, row[i]))
    }
  }
  for (const [id, row] of previous) if (!next.has(id))
    messages.push('本次未检出 ' + edition(row) + '，请查原文确认')
  return messages
}
