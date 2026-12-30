import { materialContent } from './searchReport.js'

export const versionLabel = row => '#' + row.id + ' · ' + row.title + ' · ' + row.savedAt.slice(0, 19)

// Compare the paragraphs visible in the report. Unchecked passages stay private.
function fields(item) {
  const result = new Map()
  result.set('标题', item.title)
  if (item.law) {
    for (const [key, label] of Object.entries({
      issuingAuthority: '发布机关', publishDate: '发布日期', effectiveDate: '施行日期',
      status: '状态', editionLabel: '版本', sourceUrl: '来源', lawType: '类型',
    })) result.set(label, item.law[key] || '')
    for (const row of item.articles) result.set('条文 ' + row.id, row.articleNo + ' ' + row.content)
    result.set('条文顺序', item.articles.map(r => r.articleNo).join('、'))
    result.set('版本核验', [item.check?.date, item.check?.warning, item.check?.detail].filter(Boolean).join(' · '))
  } else {
    result.set('案号与信息', item.info)
    result.set('来源', item.source)
    result.set('参照状态', item.retired ? '已通知不再参照' : '')
    for (const part of item.parts) if (part.included) result.set(part.label, part.text)
  }
  return result
}

export function compareReports(before, after) {
  const changes = []
  function compare(label, left = '', right = '') {
    if (left !== right) changes.push([label, '原稿　' + (left || '（无）'), '新稿　' + (right || '（无）')].join('\n'))
  }
  compare('报告标题', before.name, after.name)
  compare('核对日期', before.date, after.date)
  compare('研究说明', before.notes, after.notes)
  const a = new Map(before.items.map(item => [item.key, item]))
  const b = new Map(after.items.map(item => [item.key, item]))
  const common = map => [...map.keys()].filter(key => a.has(key) && b.has(key))
  compare('已有材料顺序', common(a).join(' → '), common(b).join(' → '))
  for (const key of new Set([...a.keys(), ...b.keys()])) {
    const x = a.get(key), y = b.get(key)
    if (!x || !y) {
      const item = x || y
      const data = x ? before : after
      changes.push((x ? '移除材料' : '新增材料') + ' · ' + item.title + '\n' +
        materialContent(item, data.items, data.date))
      continue
    }
    const left = fields(x), right = fields(y)
    for (const label of new Set([...left.keys(), ...right.keys()])) {
      compare(y.title + ' · ' + label, left.get(label), right.get(label))
    }
  }
  return changes.length ? '共 ' + changes.length + ' 项差异\n\n' + changes.join('\n\n') : '未发现报告内容差异'
}
