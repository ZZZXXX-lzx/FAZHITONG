export const duties = { HANDLER: '经办', REVIEWER: '复核', BOTH: '可经办或复核' }
export const memberStates = {
  INVITED: '待确认',
  ACTIVE: '已加入',
  LEFT: '已退出',
  REMOVED: '已移除',
  DECLINED: '已拒绝',
}

export function eligible(roster, role) {
  return roster.filter((m) => m.duty === 'BOTH' || m.duty === role)
}
export function memberName(m) {
  return m ? m.label + ' · #' + m.memberId : ''
}
export function splitLines(text) {
  return text
    .split(/\r\n?|\n/)
    .map((line) => line.trim())
    .filter(Boolean)
}
export function trackedIssues(text) {
  const issues = splitLines(text)
  if (issues.length > 12 || issues.some((item) => item.length > 1000))
    throw Error('每次最多 12 条意见，每条不超过 1000 字')
  if (new Set(issues).size !== issues.length) throw Error('请合并重复的复核意见')
  return issues
}
export function timeText(minutes) {
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  return (hours ? hours + ' 小时' : '') + (rest || !hours ? (hours ? ' ' : '') + rest + ' 分钟' : '')
}
export function batchKey() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID()
  const bytes = globalThis.crypto.getRandomValues(new Uint8Array(16))
  bytes[6] = (bytes[6] & 15) | 64
  bytes[8] = (bytes[8] & 63) | 128
  return [...bytes]
    .map((v, i) => ([4, 6, 8, 10].includes(i) ? '-' : '') + v.toString(16).padStart(2, '0'))
    .join('')
}
export function batchPayload(project, name, rows, roster) {
  const result = project ? { caseId: project.id } : { caseName: name.trim() }
  if (!project && (!result.caseName || result.caseName.length > 120))
    throw Error('请填写 120 字以内的案件简称')
  if (!rows.length || rows.length > 30) throw Error('每批请提交 1 至 30 项任务')
  result.items = rows.map((row, i) => {
    function reject(msg) {
      throw Error('第 ' + (i + 1) + ' 项' + msg)
    }
    const handlerMember = row.handlerMember || null
    const reviewerMember = row.reviewerMember || null
    if (handlerMember && !eligible(roster, 'HANDLER').some((m) => m.id === handlerMember))
      reject('请重新选择经办人')
    if (reviewerMember && !eligible(roster, 'REVIEWER').some((m) => m.id === reviewerMember))
      reject('请重新选择复核人')
    if (handlerMember && handlerMember === reviewerMember) reject('经办与复核须由不同账号完成')
    if (row.needsReview && !handlerMember && !reviewerMember) reject('补查须由另一账号经办或复核')
    const title = row.title.trim()
    const brief = row.brief.trim()
    if (!title || title.length > 300) reject('请填写 300 字以内的任务标题')
    if (brief.length > 10000) reject('办理说明不能超过 10000 字')
    return { title, brief, due: row.due || null, handlerMember, reviewerMember }
  })
  return result
}

// Export only identifiers, counters and validated dates. Names and notes stay out of the spreadsheet.
export function workloadCsv(report, caseId, range) {
  const columns = [
    'userId',
    'toHandle',
    'toReview',
    'late',
    'handled',
    'reviewed',
    'unanswered',
    'answered',
    'entries',
    'minutes',
  ]
  const rows = [
    [
      '统计日期',
      '案件编号',
      '工时起日',
      '工时止日',
      '成员编号',
      '待经办',
      '待复核',
      '逾期',
      '经办办结',
      '复核办结',
      '待答复',
      '待确认',
      '登记笔数',
      '有效工时（分钟）',
    ],
  ]
  const day = (s) => (/^\d{4}-\d{2}-\d{2}$/.test(s) ? s : '不限')
  const safe = (n) => (Number.isSafeInteger(n) && n >= 0 ? n : '')
  for (const person of report.people) {
    rows.push([
      day(report.today),
      caseId ? safe(caseId) : '全部',
      day(range.from),
      day(range.to),
      ...columns.map((key) => safe(person[key])),
    ])
  }
  return '\ufeff' + rows.map((row) => row.join(',')).join('\r\n') + '\r\n'
}
