import { validDay } from './lawTimeline.js'

const text = value => typeof value === 'string'
const id = value => /^[1-9]\d*$/.test(String(value))
function validEntry(item) {
  if (!text(item?.title) || !text(item.key)) return false
  if (item.law) {
    const law = item.law
    return id(law.id) && item.key === 'law:' + law.id && law.title === item.title &&
      [law.sourceUrl, law.publishDate, law.effectiveDate, law.status, law.editionLabel,
        law.issuingAuthority, law.lawType, item.check?.date, item.check?.warning, item.check?.detail]
        .every(field => field == null || text(field)) &&
      Array.isArray(item.articles) && item.articles.length > 0 &&
      item.articles.every(row => id(row?.id) && text(row.articleNo) && text(row.content))
  }
  return /^case:[1-9]\d*$/.test(item.key) && text(item.info) && text(item.source) &&
    Array.isArray(item.parts) && item.parts.every(part =>
      text(part?.label) && text(part.text) && typeof part.included === 'boolean')
}

export function validateReport(data) {
  if (data?.schema !== 1 || !text(data.name) || data.name.length > 80 ||
      !text(data.notes) || data.notes.length > 4000 || !text(data.date) ||
      (data.date && !validDay(data.date)) || !Array.isArray(data.items) ||
      !data.items.every(validEntry) || new Set(data.items.map(i => i.key)).size !== data.items.length) {
    throw Error('报告格式无法识别，已保留本页内容')
  }
  if (data.items.length > 200 || new TextEncoder().encode(JSON.stringify(data)).length > 1048576) {
    throw Error('超出账号草稿限制（200 份材料、1 MB），请精简或导出 Word')
  }
  return data
}
