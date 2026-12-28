import { regulationSource } from './regulation.js'

export function validDay(day) {
  if (typeof day !== 'string' || !/^[1-9]\d{3}-\d\d-\d\d$/.test(day)) return false
  const instant = new Date(day + 'T00:00:00Z')
  return Number.isFinite(instant.getTime()) && instant.toISOString().slice(0, 10) === day
}

export function evaluate(rows, day) {
  const valid = validDay(day)
  const notes = new Set()
  const items = rows
    .map((r) => {
      const published = validDay(r.publishDate)
      const dated = validDay(r.effectiveDate)
      const flags = []
      const source = regulationSource(r.sourceUrl)
      if (!source) flags.push('缺少可用来源链接')
      if (!published) flags.push('公布日期待核')
      if (!dated) flags.push('施行日期待核')
      if (r.editionLabel === '历史版本' || r.status === '历史版本') flags.push('历史版本，需核实适用期间')
      const changed =
        ['changed', 'review', 'pending', 'retired'].includes(r.sourceState) ||
        /失效|废止|效力已变更/.test([r.editionLabel, r.status].join(' '))
      if (changed) flags.push('来源或效力状态待复核，需查变更日期')
      const inconsistent = published && dated && r.publishDate > r.effectiveDate
      if (inconsistent) flags.push('施行早于公布，需核实日期及溯及规定')
      const treaty = r.lawType === '国际条约' || r.status === '条约索引'
      if (treaty) flags.push('条约需另核对适用范围与生效条件')
      const phase =
        published && r.publishDate > day && !inconsistent
          ? '当日尚未公布'
          : !dated
            ? '施行日待核'
            : r.effectiveDate > day
              ? '当日未到施行日'
              : '已到所载施行日'
      return {
        ...r,
        flags,
        phase,
        source,
        blocked: changed || inconsistent || treaty || !published || !source,
      }
    })
    .sort((a, b) =>
      (validDay(b.effectiveDate) ? b.effectiveDate : '').localeCompare(
        validDay(a.effectiveDate) ? a.effectiveDate : '',
      ),
    )
  if (!valid)
    return {
      message: '请选择有效的核对日期',
      notes: [],
      items: items.map((row) => ({ ...row, phase: '日期待选' })),
    }
  const reached = items.filter((x) => x.phase === '已到所载施行日')
  const latest = reached.filter((x) => x.effectiveDate === reached[0].effectiveDate)
  const unknown = items.some((x) => x.phase === '施行日待核')
  if (unknown) notes.add('存在施行日期不明的版本，无法排除其影响。')
  if (latest.length > 1) notes.add('最近施行日对应多个版本，请分别核对。')
  if (latest.some((x) => x.blocked)) notes.add('最近版本存在待核信息，不能自动回退至旧版。')
  const candidate = notes.size === 0 && latest.length === 1 ? latest[0] : null
  const message = candidate
    ? '截至所选日期最近收录版'
    : !reached.length && !unknown
      ? '库内没有在该日或之前已到施行日的版本'
      : '无法唯一确定核对版本'
  return { message, candidate, notes: [...notes], items }
}

export const caution = '仅按库内日期筛选核对线索。请查阅原文、修订或废止决定及过渡条款，确认案涉地区与时间。'

export function reportText(title, results) {
  return [
    title,
    caution,
    ...results.flatMap(({ day, result }) => [
      '',
      day + '　' + result.message,
      ...result.notes,
      ...result.items.map((x) =>
        [
          x.id === result.candidate?.id ? '优先核对' : '版本',
          x.phase,
          x.lawType,
          x.issuingAuthority || '机关未标注',
          '公布 ' + (x.publishDate || '待核'),
          '施行 ' + (x.effectiveDate || '待核'),
          x.editionLabel || x.status || '状态未标注',
          ...x.flags,
          x.source?.href || '来源待核',
        ].join('　'),
      ),
    ]),
  ].join('\n')
}
