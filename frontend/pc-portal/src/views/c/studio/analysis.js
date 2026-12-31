import { evidenceChecks } from './fieldReview.js'
import { taskLines } from './progress.js'
import { relation, discrepancies, questionDone } from './workflow.js'
import { classify, scenes, directory, timeline } from './core.js'

function snippet(text, index, length) {
  const start = Math.max(0, index - 34),
    end = Math.min(text.length, index + length + 55)
  return (start ? '…' : '') + text.slice(start, end).trim() + (end < text.length ? '…' : '')
}
function locate(text, terms) {
  const m = new RegExp(terms.join('|')).exec(text)
  if (!m) return null
  const prior = text.slice(Math.max(0, m.index - 10), m.index)
  return {
    word: m[0],
    quote: snippet(text, m.index, m[0].length),
    denied:
      /(未|不|无|否认|并非|没有|尚未|从未)(实际|收到|提供|进行|发生|存在|签署|签订|取得|任何|完成|支付){0,3}$/.test(
        prior,
      ),
  }
}
function objections(text, source) {
  const rules = []
  for (const m of text.matchAll(/否认|争议在于|不认可|拒绝|辩称|反驳|有异议|主张|是否|尚未|未履行/g)) {
    const quote = snippet(text, m.index, m[0].length)
    rules.push({ source, quote, word: m[0] })
    if (rules.length >= 5) break
  }
  return rules
}
function amounts(text, source) {
  const rows = []
  for (const m of text.matchAll(
    /(?<![\d.\-负])(?<!\d[,，])(\d{1,3}(?:[,，]\d{3})+|\d{1,12})(?:\.(\d{1,4}))?\s*(万?)元/g,
  )) {
    const amount = Number(m[1].replace(/[,，]/g, '') + '.' + (m[2] || '0')) * (m[3] ? 10000 : 1)
    if (!rows.some((x) => x.amount === amount))
      rows.push({ amount, source, quote: snippet(text, m.index, m[0].length) })
    if (rows.length === 8) break
  }
  return rows
}
export function analyze(s) {
  const facts = s.facts || '',
    files = s.files,
    dir = directory(files)
  const scene =
    scenes.find((r) => r[0] === s.scene) ||
    classify(facts || files.map((f) => f.text.slice(0, 2000)).join(' '))
  const risks = [],
    issues = [],
    disputes = objections(facts, '案情陈述'),
    money = amounts(facts, '案情陈述')
  const evidence = files.map((f, i) => {
    const name = dir[i],
      source = String(f.origin || '').trim(),
      purpose = String(f.purpose || '').trim()
    const missing = []
    if (!source) missing.push('补录来源和取得过程')
    if (!purpose) missing.push('明确证明目的')
    if (!f.text.trim()) missing.push('补录可核对的正文')
    if (f.verified !== true) missing.push('与原件逐页核对')
    if (missing.length) risks.push({ name: '材料待核', basis: name, action: missing.join('、') })
    disputes.push(...objections(f.text, name))
    money.push(...amounts(f.text, name))
    const check = /聊天|微信|截图|邮件|短信/.test(f.name + f.text.slice(0, 500))
      ? '请展示原始载体，核对账号归属、时间和前后消息。'
      : /转账|流水|收款|汇款/.test(f.name + f.text.slice(0, 500))
        ? '请核实付款人、收款人、交易流水号及款项用途。'
        : '请说明制作主体、形成时间、取得方式和原件保管情况。'
    return {
      name,
      source,
      purpose,
      verified: f.verified === true,
      check:
        (missing.length
          ? '现有记录仍需' + missing.join('、') + '，相关内容暂待核实。'
          : '已登记原件核对情况，仍需核对形成过程及证明范围。') + check,
      comment: f.response || '',
      links: [],
    }
  })
  for (const line of scene[3].split(',')) {
    const [name, ...terms] = line.split('|'),
      links = [],
      excluded = []
    const claim = locate(facts, terms)
    files.forEach((f, i) => {
      const hit = locate(f.text, terms)
      const mode = relation(f, scene[0], name)
      if (mode === 'exclude') {
        excluded.push(dir[i])
        return
      }
      if (!hit && mode !== 'include') return
      const item = evidence[i]
      item.links.push(name)
      links.push({
        ...hit,
        manual: mode === 'include',
        found: !!hit,
        quote: hit?.quote || '人工指定，正文未命中关键词，请核对原件。',
        index: i,
        name: item.name,
        verified: item.verified,
      })
    })
    const reason = !links.length
      ? excluded.length
        ? '无保留关联'
        : '正文未定位'
      : !links.some((l) => l.found)
        ? '仅人工关联，正文待核'
        : links.filter((l) => l.found).every((l) => l.denied)
          ? '只有疑似否定表述'
          : !links.some((l) => l.found && l.verified && !l.denied)
            ? '相关原件待核'
            : '已定位原件核对记录'
    if (!links.length || !links.some((l) => l.found && l.verified && !l.denied))
      risks.push({
        name: '证据缺口 · ' + name,
        basis: reason + '，检索词 ' + terms.join('、'),
        action: '查找与“' + name + '”相关的原始记录，核对主体和形成时间。',
      })
    if (links.some((l) => l.denied))
      risks.push({
        name: '表述待辨 · ' + name,
        basis: links
          .filter((l) => l.denied)
          .map((l) => l.name + ' ' + l.quote)
          .join('；'),
        action: '核实否定的对象、范围和时间，避免把提及当作认可。',
      })
    const mixed = [...new Set(links.filter(l => l.denied && links.some(other =>
      other.found && !other.denied && other.word === l.word)).map(l => l.word))]
    if (mixed.length) risks.push({
      name: '同词表述待比对 · ' + name,
      basis: links.filter(l => mixed.includes(l.word)).map(l => l.name + ' ' + l.quote).join('；'),
      action: '对照主体、时间、金额与否定范围，确认是否指向同一事实。',
    })
    issues.push({ name, terms, claim, links, reason, excluded, mixed })
  }
  for (const item of evidence) {
    if (!item.links.length && item.purpose)
      risks.push({
        name: '证明目的待关联',
        basis: item.name + ' · ' + item.purpose,
        action: '正文未命中本场景争点，请核对识别文字或在办案人补充中说明关联。',
      })
  }
  const dates = timeline([{ text: facts }, ...files])
    .slice(0, 2000)
    .map((x) => ({ ...x, source: x.id === 1 ? '案情陈述' : dir[x.id - 2] }))
  if (!dates.length)
    risks.push({
      name: '日期待补',
      basis: '未检出有效的完整年月日',
      action: '回看原件，区分签订、履行及通知等日期。',
    })
  if (new Set(money.map((x) => x.amount.toFixed(4))).size > 1)
    risks.push({
      name: '金额口径待核',
      basis: money.map((x) => x.source + ' ' + Number(x.amount.toFixed(4)) + ' 元').join('；'),
      action: '分项核对本金、付款和余额。不同金额可能属于不同交易。',
    })
  risks.push(...discrepancies(facts, files, dir), ...evidenceChecks(facts, files, dir))
  const outline = [
    '核对当事人身份、代理范围和各项请求，确认哪些事实无争议。',
    scene[4],
    ...issues.map(
      (x) =>
        '围绕“' +
        x.name +
        '”询问双方具体经过、时间和依据。' +
        (x.links.length ? '逐件出示 ' + x.links.map((l) => l.name).join('、') : '请说明能否补充相关材料。'),
    ),
    ...disputes
      .slice(0, 6)
      .map((x) => '请确认下述表述是否准确，并说明相反材料。' + x.source + '「' + x.quote + '」'),
    '逐项核对质证记录，汇总尚需补查的事实、材料与负责人。',
  ]
  return { scene: scene[0], dates, issues, risks, evidence, outline, disputes, money }
}
export function analysisText(s, a = analyze(s)) {
  return [
    '◆ 办案分析 · ' + a.scene,
    '仅供核查。陈述及关键词命中不等于事实认定，材料页码按卷宗顺序估算。',
    '◆ 案情陈述',
    s.facts || '未填写',
    '◆ 事实时间轴（最多 2000 条）',
    ...a.dates.map((d) => d.date + '　' + d.source + '　' + d.quote),
    '◆ 争议表述（各来源前 5 处）',
    ...a.disputes.map((d) => d.source + '　' + d.quote),
    '◆ 争点与证据链',
    ...a.issues.flatMap((i) => [
      i.name + '　' + i.reason,
      ...(i.mixed.length ? ['同词表述待比对 ' + i.mixed.join('、')] : []),
      '检索词 ' + i.terms.join('、'),
      i.excluded.length ? '人工排除 ' + i.excluded.join('、') : '',
      i.claim ? '案情陈述 ' + i.claim.quote : '案情未定位',
      ...i.links.map(
        (l) =>
          l.name +
          (l.manual ? ' 人工关联 ' : ' 自动命中 ') +
          (l.verified ? '已对照' : '待核') +
          (l.denied ? ' · 疑似否定' : '') +
          '　' +
          l.quote,
      ),
    ]),
    '◆ 金额线索（各来源前 8 种）',
    ...a.money.map((m) => m.source + '　' + m.quote),
    '◆ 风险与补查依据',
    ...a.risks.map((r) => r.name + '　' + r.basis + '　' + r.action),
    '◆ 补查任务（生成时依据）',
    ...(s.tasks || []).filter((t) => t.reviewKey).flatMap(taskLines),
    '◆ 庭审提纲',
    ...a.outline.map((line, i) => i + 1 + '．' + (questionDone(s, line) ? '已完成　' : '待核实　') + line),
    '◆ 逐件质证工作稿',
    ...a.evidence.flatMap((e) => [
      e.name + '　' + (e.verified ? '已对照原件' : '待核对原件'),
      '来源 ' + (e.source || '待补') + '　证明目的 ' + (e.purpose || '待补'),
      '关联争点 ' +
        (e.links.join('、') || '待核') +
        '。' +
        e.check +
        ' 请说明与证明目的的关联及材料是否完整。',
      '人工意见 ' + (e.comment || '待填写'),
    ]),
    '◆ 办案人补充',
    s.questions || '待填写',
    s.analysisNotes || '',
  ]
    .filter(Boolean)
    .join('\n')
}
