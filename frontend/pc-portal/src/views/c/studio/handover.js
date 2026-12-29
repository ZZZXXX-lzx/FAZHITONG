import { actorId, isClosed, stages } from './board.js'
import { duties, memberStates } from './team.js'

export const batchLimit = 30
export const operations = {
  ALL: '全部任务',
  FILES: '收回材料授权',
  TRANSFER: '转交未办任务',
  SEAL: '关闭已办结访问',
}
export const accessStates = { ...memberStates, DIRECT: '非团队成员', DISABLED: '账号已停用' }
export const counterKey = { ALL: 'total', FILES: 'withFiles', TRANSFER: 'ongoing', SEAL: 'done' }

export function personName(person) {
  return (person.label || '协作账号') + ' · #' + person.userId
}

export function receivers(owner, sourceId, roster, rows) {
  if (!rows.length || owner === sourceId) return []
  return [{ memberId: owner, label: '我本人', duty: 'BOTH' }, ...roster].filter(
    (entry) =>
      actorId(entry.memberId) === entry.memberId &&
      entry.memberId != null &&
      entry.memberId !== sourceId &&
      rows.every((row) => {
        const other = row.duty === 'HANDLER' ? row.reviewerId : row.handlerId
        return other !== entry.memberId && (entry.duty === 'BOTH' || row.duty === entry.duty)
      }),
  )
}

// Preserve the original revision across page changes, even if a later search returns a newer row.
export function toggleSelection(current, page, add) {
  const next = new Map(current.map((row) => [row.id, row]))
  for (const row of page) {
    if (!add) next.delete(row.id)
    else if (!next.has(row.id)) next.set(row.id, row)
  }
  if (next.size > batchLimit) throw Error('每批最多 30 项，请减少勾选或分批提交。')
  return [...next.values()]
}

export function handoverPayload(
  { sourceId, operation, rows, options, target, reason, confirmed },
  requestId,
) {
  if (!actorId(sourceId) || !['FILES', 'TRANSFER', 'SEAL'].includes(operation))
    throw Error('请核对交接账号和操作。')
  if (!rows.length || rows.length > batchLimit || new Set(rows.map((r) => r.id)).size !== rows.length)
    throw Error('请选择 1 至 30 项不同任务。')
  const items = rows.map((row) => {
    const source = row.duty === 'HANDLER' ? row.handlerId : row.reviewerId
    if (
      !actorId(row.id) ||
      !actorId(row.revision) ||
      !['HANDLER', 'REVIEWER'].includes(row.duty) ||
      source !== sourceId ||
      !Object.hasOwn(stages, row.stage) ||
      isClosed(row) ||
      (operation === 'TRANSFER' && row.stage === 'DONE') ||
      (operation === 'SEAL' && row.stage !== 'DONE') ||
      (operation === 'FILES' && !(row.fileCount > 0))
    )
      throw Error('所选任务已不适用，请刷新清单重新核对。')
    return { taskId: row.id, revision: row.revision }
  })
  const targetId = operation === 'TRANSFER' ? actorId(target) : null
  if (operation === 'TRANSFER' && (!targetId || !options.some((p) => p.memberId === targetId)))
    throw Error('请选择可接手整批任务的账号。')
  if (!reason.trim() || reason.trim().length > 300) throw Error('请填写 300 字以内的操作原因。')
  if (confirmed !== true) throw Error('请核对并确认本批次的影响。')
  return { requestId, sourceId, operation, targetId, reason: reason.trim(), confirmed, items }
}

// No free text is exported. Use only known labels, numbers and a server-formatted timestamp.
export function receiptCsv(receipt) {
  const natural = (v) => (Number.isSafeInteger(v) && v >= 0 ? v : '')
  const name = (labels, key) => (typeof key === 'string' && Object.hasOwn(labels, key) ? labels[key] : '')
  const date = receipt.createdAt
  const when = typeof date === 'string' && /^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/.test(date) ? date : ''
  const header = [
    '回执编号',
    '提交时间',
    '操作',
    '原账号',
    '接手账号',
    '案件编号',
    '任务编号',
    '分工',
    '原阶段',
    '新阶段',
    '变更后版本',
    '收回授权数',
  ]
  const lines = receipt.items.map((row) => [
    natural(receipt.id),
    when,
    name(operations, receipt.operation),
    natural(receipt.sourceId),
    natural(receipt.targetId),
    natural(row.caseId),
    natural(row.taskId),
    name(duties, row.duty),
    name(stages, row.beforeStage),
    name(stages, row.afterStage),
    natural(row.revision),
    natural(row.files),
  ])
  return '\uFEFF' + [header, ...lines].map((line) => line.join(',')).join('\r\n') + '\r\n'
}
