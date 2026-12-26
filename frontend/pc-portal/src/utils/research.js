import { regulationSource, regulationStatus } from './regulation.js'

export const sourceTypes = { CASE: '案例', REGULATION: '法规', ARTICLE: '条文' }
export function sourceLabel(kind, source) {
  if (kind === 'CASE') {
    if (source.provider === 'SEED_REF') return '模拟案例'
    return source.provider || '案例来源未标注'
  }
  return '已录入状态 · ' + regulationStatus(source.lawStatus).text
}

// Never present internal IDs, simulated cases or a manually recorded URL as an official citation.
export function sourceText(entry, source) {
  const lines = [source.title, source.origin, sourceLabel(entry.kind, source)]
  if (entry.kind !== 'CASE') {
    if (source.publishDate) lines.push('发布 ' + source.publishDate)
    if (source.effectiveDate) lines.push('施行 ' + source.effectiveDate)
    const url = regulationSource(source.sourceUrl)
    lines.push(url ? '录入的来源链接 ' + url.href : '未录入来源链接')
  }
  if (source.state === 'CHANGED') lines.push('资料自上次查看后有变动')
  lines.push('以上为库内资料，使用前请核对原始来源。')
  return lines.filter(Boolean).join('\n')
}
