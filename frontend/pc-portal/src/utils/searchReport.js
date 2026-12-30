import { isDemo, caseTitle, caseFacts, courtSource, entryNumber } from './caseSource.js'
import { evaluate } from './lawTimeline.js'
import { articleExcerpt, regulationSource } from './regulation.js'

// Keep separate editions even if their titles and article numbers coincide.
export function mergeArticles(items, law, rows, selected) {
  const key = 'law:' + law.id
  const previous = items.find(item => item.key === key)
  const ids = new Set([...selected, ...(previous?.articles || []).map(a => a.id)])
  const articles = rows.flatMap(({ id, articleNo, content }) =>
    id && ids.has(id) ? [{ id, articleNo, content }] : [])
  if (!law.id || articles.length !== ids.size || !articles.length || articles.some(a => !a.content?.trim())) {
    throw Error('条文有变动或缺失，请重新核对后加入')
  }
  const { title, issuingAuthority, publishDate, effectiveDate, status, editionLabel, sourceUrl, lawType } = law
  const metadata = { id: law.id, title, issuingAuthority, publishDate, effectiveDate, status, editionLabel, sourceUrl, lawType }
  const entry = { key, title, law: metadata, articles }
  return previous ? items.map(item => item.key === key ? entry : item) : [...items, entry]
}

export function caseEntry(row, title, facts, url, number) {
  const parts = [
    ['案情与摘要', facts], ['要点', row.focusPoints], ['引用依据', row.judgmentBasis],
    ['结果或办理进展', row.judgmentResult],
  ].filter(([, text]) => text?.trim()).map(([label, text]) => ({ label, text, included: true }))
  return {
    key: 'case:' + row.id, title, parts, retired: !!row.retired,
    source: regulationSource(url)?.href || (number ? 'CaseReaderCN 整理版 · 入库编号 ' + number : ''),
    info: [row.courtName, row.caseYear, row.causeName, row.caseNo].filter(Boolean).join(' · '),
  }
}

export function reviewFlags(entry, items, date) {
  const flags = []
  if (entry.law) {
    const law = entry.law
    if (entry.check?.date === date && entry.check.warning) flags.push(entry.check.warning)
    if (items.some(r => r.law && r.key !== entry.key && r.title === entry.title)) flags.push('同名多版本')
    for (const label of new Set([law.editionLabel, law.status])) {
      if (/历史|废止|失效|变更|尚未施行/.test(label || '')) flags.push(label)
    }
    if (date && law.effectiveDate && law.effectiveDate > date) flags.push('施行或生效日晚于核对日')
    if (!law.effectiveDate) flags.push('缺少施行或生效日')
    if (!regulationSource(law.sourceUrl)) flags.push('缺少原文链接')
  } else {
    if (entry.retired) flags.push('已通知不再参照')
    if (!entry.source?.startsWith('https://')) flags.push('请核对案例原文')
  }
  return flags
}

export function reportContent(items, date, notes) {
  const lines = [
    '检索工作稿 · ' + (date ? '核对日期 ' + date : '未指定核对日期'),
    '按选材时的库内记录整理。日期提示不能证明效力或适用性，引用前请复核原文。',
  ]
  if (notes.trim()) lines.push('研究说明：', notes.trim())
  items.forEach((entry, i) => {
    lines.push('', '材料 ' + (i + 1) + '：', materialContent(entry, items, date))
  })
  return lines.join('\n')
}

export function batchEntries(items, rows) {
  const keys = new Set(items.map(item => item.key))
  const added = []
  for (const row of rows) {
    const key = 'case:' + row.id
    if (!row.id || row.retired || isDemo(row) || keys.has(key)) continue
    keys.add(key)
    added.push(caseEntry(row, caseTitle(row), caseFacts(row), courtSource(row), entryNumber(row)))
  }
  return added
}

export function checkEdition(entry, rows, date) {
  const edition = rows.find(r => String(r.id) === String(entry.law.id))
  if (!edition || edition.title !== entry.title || edition.publishDate !== entry.law.publishDate ||
      edition.effectiveDate !== entry.law.effectiveDate || edition.sourceUrl !== entry.law.sourceUrl)
    return { date, warning: '原版本信息已变化，请重新选取条文' }
  const { candidate, message, notes, items } = evaluate(rows, date)
  const current = items.find(r => r.id === edition.id)
  const warning = !candidate ? message : candidate.id !== edition.id ? '所选版本与核对日最近收录版不同' : ''
  const detail = [
    candidate && '最近收录版公布日 ' + candidate.publishDate,
    ...current.flags, ...notes,
  ].filter(Boolean).join('。')
  return { date, warning: warning || current.flags.join('、'), detail }
}

export function materialContent(entry, items, date) {
  const lines = []
  const flags = reviewFlags(entry, items, date)
  if (flags.length) lines.push('待核对　' + flags.join('、'))
  if (entry.law) {
    if (entry.check?.date === date && entry.check.detail) lines.push('版本核验　' + entry.check.detail)
    lines.push(articleExcerpt(entry.law, entry.articles))
  }
  else {
    lines.push(entry.title, entry.info, '来源：' + (entry.source || '未附来源'))
    for (const part of entry.parts) if (part.included) lines.push(part.label + '：', part.text)
  }
  return lines.join('\n')
}
