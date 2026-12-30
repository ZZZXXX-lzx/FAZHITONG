export function sourceKind(row) {
  const url = row.source || ''
  if (/^https:\/\/www\.court\.gov\.cn\/shenpan\/xiangqing\/\d+\.html$/.test(url)) return 'guidance'
  if (/^https:\/\/www\.court\.gov\.cn\/zixun\/xiangqing\/\d+\.html#case-[a-f0-9]{32}$/.test(url)) return 'court'
  const match = /^https:\/\/www\.spp\.gov\.cn\/(?:[a-z0-9_]+\/){1,4}\d{6}\/t\d{8}_\d+\.shtml#(case|procuratorial)-[a-f0-9]{32}$/.exec(url)
  return match ? (match[1] === 'case' ? 'spp' : 'procuratorial') : ''
}

export function courtSource(row) {
  return sourceKind(row) ? row.source.split('#')[0] : null
}

export function isDemo(row) {
  return ['本地演示案例', 'SEED_REF'].includes(row.source)
}

export function entryNumber(row) {
  return isReference(row) ? row.source.match(/\d{4}-\d{2}-\d-\d{3}-\d{3}$/)?.[0] || '' : ''
}

export function isReference(row) {
  return row.source?.startsWith('人民法院案例库参考案例（CaseReaderCN ')
}

export function caseTitle(row) {
  if ((courtSource(row) || isReference(row)) && row.abstractText) return row.abstractText.split('\n', 1)[0]
  return row.causeName || '案例详情'
}

export function caseFacts(row) {
  return (courtSource(row) || isReference(row)) ? (row.abstractText || '').replace(/^[^\n]*\n/, '') : row.abstractText
}
