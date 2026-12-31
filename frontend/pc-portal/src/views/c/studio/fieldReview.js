// Only compare explicitly labelled values. Keep the original text for review.
const patterns = [
  ['money', /合同总金额|合同总价款?|合同金额|借款本金|首付款|保证金|押金|尾款|月租金|定金|订金/g, /(?:人民币|[¥￥])?\s*(\d{1,3}(?:[,，]\d{3})+|\d{1,15})(?:\.(\d{1,4}))?\s*(万?)元/],
  ['date', /签订日期|生效日期|付款截止日(?:期)?|交付日期|交货日期|到期日(?:期)?|还款日(?:期)?/g, /([12]\d{3})(?:年(\d{1,2})月(\d{1,2})日?|([./-])(\d{1,2})\4(\d{1,2}))(?!\d)/],
  ['days', /付款期限|交付期限|验收期限|质保期|通知期限|租赁期限/g, /(\d{1,5})\s*(个工作日|工作日|个自然日|自然日|天|日|个月|月|年)/],
  ['rate', /违约金比例|年利率|月利率|日利率|首付比例|预付款比例/g, /(\d{1,4})(?:\.(\d{1,6}))?\s*[%％]/],
]
const labels = { 合同总金额:'合同总价', 合同总价款:'合同总价', 付款截止日期:'付款截止日',
  到期日期:'到期日', 还款日期:'还款日', 交货日期:'交付日期' }

function normalize(type, m) {
  if (type === 'date') {
    const year = +m[1], month = +(m[2] || m[5]), day = +(m[3] || m[6])
    const d = new Date(Date.UTC(year, month-1, day))
    return d.getUTCMonth() === month-1 && d.getUTCDate() === day ? d.toISOString().slice(0,10) : ''
  }
  if (type === 'days') return Number(m[1]) + m[2].replace(/^个?(工作日|自然日|月)$/, '个$1')
  const digits = m[1].replace(/[,，]/g,'') + (m[2] || '')
  const scale = (m[2]?.length || 0) - (m[3] ? 4 : 0)
  const fixed = digits.padStart(scale + 1,'0')
  const value = scale > 0 ? fixed.slice(0,-scale) + '.' + fixed.slice(-scale) : digits + '0'.repeat(-scale)
  return value.replace(/^0+(?=\d)/,'').replace(/(\.\d*?)0+$/, '$1').replace(/\.$/,'') + (type === 'rate' ? '%' : '元')
}

export function fields(text) {
  const found = []
  for (const [kind, names, format] of patterns) {
    const re = new RegExp('^(?:' + format.source + ')')
    for (const hit of text.matchAll(names)) {
      const label = labels[hit[0]] || hit[0]
      if (/(?:非|不含|不计|不包括|原定|原|并非)$/.test(text.slice(Math.max(0,hit.index-4),hit.index))) continue
      const start = hit.index
      const offset = start + hit[0].length
      const rest = text.slice(offset,offset + 90)
      const prefix = rest.match(/^\s*(?:为|是|约定为)?\s*[:：]?\s*/)[0]
      const match = re.exec(rest.slice(prefix.length))
      if (!match) continue
      const value = normalize(kind,match)
      const end = offset + prefix.length + match[0].length
      if (!value || /^\s*(?:至|到|~|～|—|[-–]|以上|以下|以内|左右|起算)/.test(text.slice(end,end+16))) continue
      found.push({label, value, start, end, quote:text.slice(Math.max(0,start-15),end+18).trim()})
      if (found.length === 201) return found
    }
  }
  return found.sort((a,b) => a.start - b.start)
}

export function compareFields(sources, single = false) {
  const groups = new Map()
  let truncated = false
  for (const [index, source] of sources.entries()) {
    const rows = fields(source.text)
    if (rows.length > 200) truncated = true
    for (const row of rows.slice(0,200)) {
      if (!groups.has(row.label)) groups.set(row.label, new Map())
      const bySource = groups.get(row.label)
      if (!bySource.has(index)) bySource.set(index, new Map())
      const values = bySource.get(index)
      if (!values.has(row.value)) values.set(row.value, {...row,index,source:source.name})
    }
  }
  const checks = []
  for (const [label, group] of groups) {
    const rows = [...group.values()].flatMap(values => [...values.values()])
    const multiple = [...group.values()].some(v => v.size > 1)
    if (group.size === 1 && !single) continue
    if (!multiple && group.size > 1 && new Set(rows.map(r => r.value)).size === 1) continue
    const reason = multiple ? '同一来源有多个值' : group.size === 1 ? '仅一版识别到' : '数值不同'
    checks.push({label,reason,rows})
  }
  return {checks,truncated}
}

export function reviewBasis(rows) {
  return rows.slice(0,12).map(r => r.source + '（' + r.value + '）「' + r.quote.replace(/\s+/g,' ') + '」')
    .concat(rows.length > 12 ? ['另有 ' + (rows.length-12) + ' 条，请对照原文'] : []).join('\n')
}

export function evidenceChecks(facts, files, dir) {
  const {checks, truncated} = compareFields([{name:'案情陈述',text:facts},
    ...files.map((f,i) => ({name:dir[i],text:f.text}))])
  const risks = checks.map(({label,rows,reason}) => ({
    name:'跨来源差异 · ' + label + '（' + reason + '）',
    basis:reviewBasis(rows),
    action:'先核对是否属于同一交易、期间和版本，再逐份核对' + label + '。',
    fileIndexes:[...new Set(rows.filter(r => r.index).map(r => r.index-1))],
  }))
  if (truncated) risks.push({name:'字段核对范围受限',basis:'单份材料超过 200 条字段记录',action:'请拆分后重新核对。'})
  return risks
}
