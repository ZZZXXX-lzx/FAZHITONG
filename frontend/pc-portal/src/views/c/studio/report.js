import { directory, timeline, fees, clauses, title, scenes, classify, checklist } from './core'
import { analysisText } from './analysis.js'
export function report(s, sections) {
  const rows = [
    s.name || '法律研究报告',
    new Date().toLocaleDateString() + '　工作稿 · 引用前请核对官方原文及适用版本',
  ]
  if (sections.includes('类案研究')) {
    rows.push('◆ 类案研究', s.notes)
    for (const r of s.selected)
      rows.push(
        '◆ ' + title(r),
        '检索条件　' + r.researchQuery,
        '来源　' + r.source,
        (r.retired ? '不再参照　' : '') + [r.caseYear, r.courtName, r.causeName].filter(Boolean).join(' · '),
        r.abstractText,
        '要点　' + (r.focusPoints || '原材料未标明'),
        '结果　' + (r.judgmentResult || '未单列'),
        '引文　' + (r.judgmentBasis || '未单列'),
      )
  }
  if (sections.includes('办案分析')) rows.push(analysisText(s))
  if (sections.includes('证据目录')) {
    const dir = directory(s.files)
    rows.push('◆ 证据目录')
    s.files.forEach((f, i) =>
      rows.push(
        dir[i] + (f.verified ? '　已核对' : '　待核对'),
        '来源　' + (f.origin || '待补'),
        '证明目的　' + (f.purpose || '待补'),
      ),
    )
    rows.push(
      '◆ 日期线索 · 须核对原文',
      ...timeline(s.files).map((x) => x.date + '　证据 ' + x.id + '　' + x.quote),
    )
  }
  if (sections.includes('庭审准备')) {
    const scene =
      scenes.find((x) => x[0] === s.scene) ||
      classify(s.facts || s.files.map((f) => f.text.slice(0, 2000)).join(' '))
    rows.push(
      '◆ ' + scene[0],
      s.facts,
      scene[4],
      s.questions,
      ...checklist(scene, s.files).map(
        (x) => x.label + '　' + (x.ids.length ? '证据 ' + x.ids.join('、') : '待查'),
      ),
    )
    s.drafts.forEach((d) => rows.push('◆ ' + d.title + ' · ' + d.source, d.text))
  }
  if (sections.includes('工时交接')) {
    rows.push(
      '◆ 交接事项',
      s.handover,
      ...s.tasks.map((t) => [t.task, t.owner, t.due, t.done ? '完成' : '待办'].join('　')),
      '◆ 工时清单',
      ...s.hours.map((r) =>
        [
          r.date,
          r.work,
          r.minutes + ' 分钟',
          r.rate + ' 元/时',
          fees([r]).toFixed(2) + ' 元',
          r.paid ? '已收' : '待收',
        ].join('　'),
      ),
      '合计 ' + fees(s.hours).toFixed(2) + ' 元',
    )
  }
  if (sections.includes('合同检查')) {
    rows.push('◆ 审阅意见', s.review)
    s.contracts
      .filter((c) => c.text)
      .forEach((c) =>
        rows.push('◆ ' + c.name, ...clauses(c.text).map((x) => x.label + '　' + (x.excerpt || '未定位'))),
      )
  }
  return rows.filter(Boolean).join('\n\n')
}
