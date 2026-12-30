export function regulationStatus(status) {
  const text = typeof status === 'string' ? status.trim() : ''
  return { text: text || '状态未标注', type: text === '现行有效' ? 'success' : 'info' }
}

export function regulationSource(value) {
  if (typeof value !== 'string') return null
  const href = value.trim()
  if (!/^https?:\/\//i.test(href) || href.length > 2048 || /[\s\\\u0000-\u001f\u007f]/.test(href)) return null
  try {
    const url = new URL(href)
    if (!url.hostname || url.username || url.password) return null
    return { href, host: url.hostname }
  } catch {
    return null
  }
}

const digits = { 零: 0, 〇: 0, 一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 }
const units = { 十: 10, 百: 100, 千: 1000, 万: 10000 }

function ordinal(text) {
  if (/^\d+$/.test(text)) return Number(text)
  if (!/[十百千万]/.test(text)) {
    if (![...text].every(char => char in digits)) return NaN
    return Number([...text].map(char => digits[char]).join(''))
  }
  let total = 0, section = 0, digit = 0
  let pendingDigit = false, lastUnit = Infinity
  for (const char of text) {
    if (char in digits) {
      if (pendingDigit && digit !== 0) return NaN
      digit = digits[char]
      pendingDigit = true
    } else if (char === '万') {
      if (total || section + digit <= 0) return NaN
      total += (section + digit) * 10000
      section = 0
      digit = 0
      pendingDigit = false
      lastUnit = Infinity
    } else {
      const unit = units[char]
      if (!unit || unit >= lastUnit || (pendingDigit && digit === 0)) return NaN
      if (!pendingDigit && !(char === '十' && total === 0 && section === 0)) return NaN
      section += (pendingDigit ? digit : 1) * unit
      lastUnit = unit
      digit = 0
      pendingDigit = false
    }
  }
  return total + section + digit
}

export function articleKey(value) {
  if (typeof value !== 'string') return null
  const text = value.normalize('NFKC').replace(/\s+/g, '')
  // Accept a full article reference, optionally followed by a paragraph/item.
  // Keep inserted articles (e.g. 第十条之一) distinct from the base article.
  const match = text.match(/^第?([\d零〇一二两三四五六七八九十百千万]+)(?:条(?:之([\d零〇一二两三四五六七八九十百千万]+))?)?(?:第[\d零〇一二两三四五六七八九十百千万]+款)?(?:第[\d零〇一二两三四五六七八九十百千万]+项)?$/)
  if (!match) return null
  const main = ordinal(match[1])
  const suffix = match[2] ? ordinal(match[2]) : null
  if (!Number.isSafeInteger(main) || main <= 0 || (suffix !== null && (!Number.isSafeInteger(suffix) || suffix <= 0))) return null
  return suffix === null ? String(main) : `${main}-${suffix}`
}

export function findReferencedArticle(articles, reference) {
  const key = articleKey(reference)
  if (!key) return null
  // Ambiguous duplicate numbers must be checked manually rather than picking one.
  const matches = articles.filter(article => articleKey(article.articleNo) === key)
  return matches.length === 1 ? matches[0] : null
}

// Resolve both endpoints in this edition. Preserve inserted articles and document order.
export function articleSelection(rows, input) {
  const parts = input.normalize('NFKC').split(/[,、;]+/).map(s => s.trim())
  const ranges = parts.map(part => part.split(/[-至到~—–]/))
  if (parts.length === 1 && ranges[0].length === 1) return null
  if (!ranges.some(pair => articleKey(pair[0]))) return null
  const positions = new Map()
  rows.forEach((row, i) => {
    const key = articleKey(row.articleNo)
    if (key) positions.set(key, positions.has(key) ? -1 : i)
  })
  const selected = new Set()
  for (const pair of ranges) {
    const lo = positions.get(articleKey(pair[0]))
    const hi = positions.get(articleKey(pair[pair.length - 1]))
    if (pair.length > 2 || !(lo >= 0 && hi >= lo)) return []
    for (let i = lo; i <= hi; i++) selected.add(i)
  }
  return rows.filter((_, i) => selected.has(i))
}

// Export only the displayed edition's records, in the order of the original text.
export function articleExcerpt(law, articles) {
  const source = regulationSource(law.sourceUrl)
  const metadata = [
    '《' + law.title + '》条文摘录（' + articles.length + ' 条）',
    '发布机关：' + (law.issuingAuthority || '未标注'),
    '发布日期：' + (law.publishDate || '未标注'),
    (law.lawType === '国际条约' ? '国际生效日期：' : '施行日期：') + (law.effectiveDate || '未标注'),
    '版本：' + (law.editionLabel || law.status || '未标注'),
    '来源：' + (source?.href || '未附原文链接'),
    '请结合适用时间核对官方原文和效力状态。',
  ]
  const paragraphs = articles.map(({ articleNo, content }) => {
    const body = (content || '').trim()
    if (!body) throw new Error('条文缺少正文，请先核对原文')
    return articleNo && !body.startsWith(articleNo) ? articleNo + '　' + body : body
  })
  return [metadata.join('\n'), ...paragraphs].join('\n\n')
}
