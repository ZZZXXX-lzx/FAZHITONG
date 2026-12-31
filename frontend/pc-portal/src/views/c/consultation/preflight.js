import { classify, checklist, redact } from '../studio/core.js'

export function preflight(question) {
  const scene = classify(question)
  const missing = checklist(scene,[{name:'',text:question,purpose:''}])
    .filter(row => !row.ids.length && !question.includes(row.label)).map(row => row.label)
  if (!/(?:\d{4}[年./-]|\d{1,2}月|昨天|今天|去年|今年|上周|上个月|[一二三四五六七八九十\d]+天前)/.test(question))
    missing.unshift('发生时间')
  const masked = redact(question.replace(/(?<!\d)(?:\+?86[ -]?)?1[3-9]\d[ -]?\d{4}[ -]?\d{4}(?!\d)/g,'[手机]'))
  return {scene:scene[0], followup:scene[4], missing:[...new Set(missing)], masked}
}
