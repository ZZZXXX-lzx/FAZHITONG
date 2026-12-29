import { timeline } from './core.js'

export function relation(file, scene, issue) {
  return file.relations?.[scene + ' / ' + issue] || 'auto'
}
export function setRelation(file, scene, issue, value) {
  const key = scene + ' / ' + issue
  file.relations ??= {}
  if (value === 'auto') delete file.relations[key]
  else file.relations[key] = value
}

export function discrepancies(facts, files, dir) {
  const groups = new Map()
  ;[facts, ...files.map((f) => f.text)].forEach((text, index) => {
    const source = index ? dir[index - 1] : '案情陈述'
    for (const m of text.matchAll(/[^。！？；\n]+/g)) {
      const line = m[0]
      const verbs = [...line.matchAll(/转账|还款|收款|交付|签收|签订|入职|离职|付款|退款|发货|支付/g)]
      if (verbs.length !== 1) continue
      const verb = verbs[0],
        key = verb[0]
      const prefix = line.slice(Math.max(0, verb.index - 12), verb.index)
      if (/(?:拟|计划|应当|应于|将于|预计|是否|要求|约定)/.test(prefix)) continue
      const denied = /(?:否认|未|没有|不曾|并非|未曾)(?:实际|收到|完成|进行|发生){0,2}$/.test(prefix)
      const confirmed =
        /(?:已|确实|已经|确认|完成)(?:实际|收到|完成|进行|发生){0,2}$/.test(prefix) ||
        /^(成功|完成)/.test(line.slice(verb.index + key.length))
      const dates = timeline([{ text: line }])
      const money = [
        ...line.matchAll(
          /(?<![\d.\-负])(?<!\d[,，])(\d{1,3}(?:[,，]\d{3})+|\d{1,12})(?:\.\d{1,4})?\s*万?元/g,
        ),
      ]
      const amount =
        money.length === 1
          ? Number(money[0][0].replace(/[,，\s万元]/g, '')) * (money[0][0].includes('万') ? 10000 : 1)
          : null
      const values = {
        表述: denied ? '否定' : confirmed ? '肯定' : null,
        日期: dates.length === 1 ? dates[0].date : null,
        金额: amount === null ? null : Number(amount.toFixed(4)) + ' 元',
      }
      for (const [kind, value] of Object.entries(values)) {
        if (!value) continue
        const id = key + ' · ' + kind
        const row = {
          source,
          index,
          value,
          quote: line.slice(Math.max(0, verb.index - 50), verb.index + 65).trim(),
        }
        const group = groups.get(id) || {}
        group.first ??= row
        if (!group.other && group.first.index !== index && group.first.value !== value) group.other = row
        if (!group.variant && group.first.index === index && group.first.value !== value) group.variant = row
        if (!group.other && group.variant && group.first.index !== index && group.variant.value !== value) {
          group.first = group.variant
          group.other = row
        }
        groups.set(id, group)
      }
    }
  })
  return [...groups]
    .filter(([, g]) => g.other)
    .map(([key, g]) => ({
      name: '跨来源差异 · ' + key,
      basis: [g.first, g.other].map((r) => r.source + '（' + r.value + '）「' + r.quote + '」').join('\n'),
      action: '先确认是否为同一事项，再核对主体、日期、金额及原始凭证。',
    }))
}

export function questionDone(s, step) {
  return s.completedQuestions?.includes(step) === true
}
export function markQuestion(s, step, done) {
  const set = new Set(s.completedQuestions || [])
  if (done) set.add(step)
  else set.delete(step)
  s.completedQuestions = [...set]
}
export function riskKey(r, scene, files) {
  const basis = r.basis.replace(/证据 (\d+)　([^\n]*?)　P\d+(?:–\d+)?/g, (match, n, name) => {
    const id = files[Number(n) - 1]?.evidenceId
    return id ? '材料 ' + id + ' ' + name : match
  })
  const parts = r.name.startsWith('跨来源差异') ? basis.split('\n') : basis.split('；')
  return JSON.stringify([scene, r.name, parts.sort(), r.action])
}
export function generateTasks(
  s,
  a,
  owner,
  due,
  makeId = () => crypto.randomUUID?.() || Array.from(crypto.getRandomValues(new Uint32Array(4))).join('-'),
) {
  for (const f of s.files) f.evidenceId ??= makeId()
  const keys = new Set(s.tasks.map((t) => t.reviewKey))
  let count = 0
  for (const r of a.risks) {
    const key = riskKey(r, a.scene, s.files)
    if (keys.has(key)) continue
    s.tasks.push({
      task: r.name + ' · ' + r.action,
      owner: owner.trim() || '待分配',
      due: due || '',
      done: false,
      reviewKey: key,
      reviewBasis: r.basis,
    })
    keys.add(key)
    count++
  }
  return count
}
export function validWorkflow(s) {
  return (
    (s.completedQuestions == null ||
      (Array.isArray(s.completedQuestions) && s.completedQuestions.every((q) => typeof q === 'string'))) &&
    (s.versions == null ||
      (Array.isArray(s.versions) &&
        s.versions.length <= 12 &&
        s.versions.every(
          (v) => v && typeof v.name === 'string' && typeof v.body === 'string' && typeof v.at === 'string',
        ))) &&
    s.files.every(
      (f) =>
        (f.evidenceId == null || typeof f.evidenceId === 'string') &&
        (f.relations == null ||
          (typeof f.relations === 'object' &&
            !Array.isArray(f.relations) &&
            Object.values(f.relations).every((v) => ['include', 'exclude'].includes(v)))),
    )
  )
}
