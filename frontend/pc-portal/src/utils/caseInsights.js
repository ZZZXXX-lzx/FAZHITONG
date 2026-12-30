export function title(r) {
  return (r.abstractText?.split('\n')[0] || r.causeName || '案例 ' + r.id).slice(0, 100)
}
const patterns = [
  ['维持原判或裁定', /维持原(?:判|裁定)|维持一审(?:判决|裁定)/],
  ['撤销或改判', /撤销[^。\n；]{0,75}(?:判决|裁定)|依法改判|改判为/],
  ['发回重审', /发回[^，。\n]{0,28}重审/],
  ['驳回请求或起诉', /驳回[^，。；\n]{0,30}(?:诉讼请求|起诉|再审申请)/],
  ['调解或和解', /达成(?:了)?(?:调解|和解)协议|调解成功|调解结案/],
  ['撤诉', /准许[^。\n]{0,24}撤(?:回起)?诉|撤诉结案/],
  ['刑事判处', /判处[^。\n]{0,18}(?:有期徒刑|拘役|无期徒刑|死刑|罚金)/],
  ['给付或赔偿', /(?:判决|判令)[^。\n]{0,45}(?:支付|偿还|赔偿|返还|给付)/],
]
export function signals(r) {
  const section = r.fullText?.match(/【(?:裁判内容|裁判结果|判决结果|调解结果)】([^【]+)/)?.[1]
  const sources = [
    ['结果栏', r.judgmentResult],
    ['正文结果段', section],
    ['案情摘要', r.abstractText],
    ['正文', r.fullText?.split(/\n(?:裁判要旨|关联索引)\s*\n/)[0]],
  ]
  const found = []
  for (const [from, text] of sources) {
    if (!text) continue
    for (const [label, re] of patterns) {
      const m = Array.from(text.matchAll(new RegExp(re.source, 'g'))).find((hit) => {
        const before = text.slice(Math.max(0, hit.index - 12), hit.index)
        return (
          !/(?:尚未|未能|未|无法|没有|不能|不予|并非|未曾|请求|要求|申请|建议|主张|希望|诉请|应当|不应)(?:法院|依法|双方|人民法院|予以|能够){0,2}$/.test(
            before,
          ) && !/(?:无需|不予|不应|无须|不再|不得)(?:向.{1,10})?(?:支付|返还|给付|偿还|赔偿)/.test(hit[0])
        )
      })
      if (m)
        found.push({ label, from, quote: text.slice(Math.max(0, m.index - 45), m.index + m[0].length + 45) })
    }
    if (found.length) break
  }
  return found
}
function terms(r) {
  const words = new Map()
  const text = [r.focusPoints?.slice(0, 900), r.abstractText?.slice(0, 1400)].join(' ')
  for (const part of text.match(/[\u4e00-\u9fff]{2,}/g) || []) {
    for (let i = 0; i < part.length - 1; i++) {
      const s = part.slice(i, i + 2)
      words.set(s, Math.min(3, (words.get(s) || 0) + 1))
    }
  }
  return words
}
function overlap(a, b) {
  let dot = 0,
    x = 0,
    y = 0
  for (const [k, n] of a) {
    dot += n * (b.get(k) || 0)
    x += n * n
  }
  for (const n of b.values()) y += n * n
  return x * y ? dot / Math.sqrt(x * y) : 0
}
function articles(r) {
  return new Set(
    (
      r.judgmentBasis?.match(
        /《[^》\n]{1,90}》(?:（[^）\n]{1,45}）)?\s*第[零〇一二三四五六七八九十百千万\d]+条(?:之[一二三四五六七八九十\d]+)?/g,
      ) || []
    ).map((x) => x.replace(/\s/g, '')),
  )
}
export function rank(seed, rows) {
  const base = terms(seed),
    laws = articles(seed),
    ids = new Set([String(seed.id)])
  const ranked = []
  for (const r of rows) {
    if (!r.id || ids.has(String(r.id)) || r.retired) continue
    ids.add(String(r.id))
    const shared = [...articles(r)].filter((x) => laws.has(x))
    const match = overlap(base, terms(r))
    const same = !!seed.causeName && seed.causeName === r.causeName
    const score = Math.round(70 * match + (same ? 10 : 0) + (shared.length ? 20 : 0))
    const hits = signals(r)
    ranked.push({
      r,
      shared,
      match: Math.round(match * 100),
      same,
      score,
      hits,
      label: hits.length > 1 ? '多类表述' : hits[0]?.label || '未识别',
    })
  }
  return ranked.sort((a, b) => b.score - a.score || Number(b.r.id) - Number(a.r.id))
}
export function counts(rows) {
  const groups = new Map()
  for (const x of rows)
    for (const label of new Set(x.hits.length ? x.hits.map((h) => h.label) : ['未识别']))
      groups.set(label, (groups.get(label) || 0) + 1)
  return [...groups].sort((a, b) => b[1] - a[1])
}
export function report(seed, rows, scope) {
  return [
    '案例研究摘录 • ' + new Date().toISOString(),
    title(seed) + ' #' + seed.id,
    seed.source || '未标来源',
    ...stages(seed).map((x) => x.stage + ' ' + x.entry + ' ' + x.quote),
    ...signals(seed).map((x) => x.label + ' ' + x.quote),
    scope,
    '按记录去重，同类每篇只计一次，多类可重叠。仅统计原文表述，含不同审级或当事人请求，不代表终审结论或胜诉率。',
    '排序分 = 文本相似度 × 70 + 同案由 10 + 同法条文本 20',
    ...counts(rows).map(([k, n]) => k + ' ' + n + ' 篇'),
    ...rows.map((x) =>
      [
        title(x.r) + ' #' + x.r.id,
        x.r.source || '未标来源',
        x.label + ' · 排序分 ' + x.score,
        ...x.shared,
        ...(x.quote ? ["要点原句 · " + x.quote] : []),
        ...x.hits.map((h) => h.from + ' · ' + h.label + '：' + h.quote),
      ].join('\n'),
    ),
  ].join('\n\n')
}

// Use only literal docket references from the source's own procedural index.
export function stages(r) {
  const text = r.fullText || ''
  const list = [],
    seen = new Set()
  for (const m of text.matchAll(/^(一审|二审|再审|执行|申诉|抗诉)[：:][ \t]*([^\n]{1,200})$/gm)) {
    const number = m[2].match(/[（(]\d{4}[）)][\u4e00-\u9fffA-Za-z0-9]{1,30}号/)?.[0]
    if (!number || seen.has(number)) continue
    seen.add(number)
    const index = text.indexOf(number)
    const rest = text.slice(index + number.length, index + number.length + 450)
    const sentence = rest.match(
      /^(?:民事|刑事|行政|执行|国家赔偿)?(?:判决|裁定|决定)(?:书)?[：:][^\n。]+。?/,
    )?.[0]
    list.push({ stage: m[1], entry: m[2], quote: index < m.index && sentence ? number + sentence : '' })
  }
  return list
}

// Use only the source's focus field. Do not turn a party's request in the facts into a holding.
export function focusQuote(row, term) {
  const key = term.trim()
  if (!key) return ''
  const sentence = row.focusPoints?.match(/[^。！？\n]+[。！？]?/g)?.find(s => s.includes(key))
  return sentence?.trim() || ''
}

export function focusMatches(rows, term) {
  if (!term.trim()) return rows
  return rows.flatMap(x => {
    const quote = focusQuote(x.r, term)
    return quote ? [{ ...x, quote }] : []
  })
}

// Compare wording, without assigning a holding or treating silence as agreement.
const pairs = [
  ['支持', '不予支持|不应支持|不支持', '应予支持|应当支持|予以支持'],
  ['认定', '不应认定|不能认定|不予认定|不得认定', '应当认定|可以认定|应认定'],
  ['承担', '不应承担|无需承担|不承担', '应当承担|应承担'],
  ['构成', '不构成', '构成'],
]
export function wording(quote) {
  if (!quote) return []
  const labels = []
  for (const [topic, negative, positive] of pairs) {
    const seen = new Set()
    for (const match of quote.matchAll(new RegExp('(' + negative + ')|' + positive, 'g'))) {
      const prefix = quote.slice(0, match.index)
      if (/(?:未|非|不|无|不能|并非|不得|不予|是否|没有|难以|无法|并不|未必|尚未|禁止|拒绝|否认)$/.test(prefix)) continue
      if (/^(?:要件|条件|与否)/.test(quote.slice(match.index + match[0].length))) continue
      const side = match[1] ? '否定' : '肯定'
      if (!seen.has(side)) labels.push({ topic, side, text: match[0] })
      seen.add(side)
    }
  }
  return labels
}

export function compareCourts(rows, left, right) {
  const sides = [left, right].map(name => rows.filter(x => name && x.r.courtName === name))
  const contrasts = []
  if (left && right && left !== right) {
    const index = sides.map(group => {
      const map = new Map()
      for (const row of group) for (const hit of wording(row.quote)) {
        const key = hit.topic + hit.side
        if (!map.has(key)) map.set(key, { ...hit, row })
      }
      return map
    })
    for (const hit of index[0].values()) {
      const other = index[1].get(hit.topic + (hit.side === '否定' ? '肯定' : '否定'))
      if (other) contrasts.push([hit, other])
    }
  }
  return { sides, contrasts }
}

export function mergeRanked(previous, seed, page) {
  const seen = new Set(previous.map(x => String(x.r.id)))
  const added = rank(seed, page.filter(r => !seen.has(String(r.id))))
  return previous.concat(added).sort((a, b) => b.score - a.score || Number(b.r.id) - Number(a.r.id))
}
