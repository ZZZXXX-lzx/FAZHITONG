export const scenes = [
  [
    '借款追讨',
    '借钱|借款|欠条|借条|还钱|欠款|民间借贷',
    '民间借贷',
    '借款约定|借条|借款合同,实际交付|转账|汇款|收条,还款情况|还款|催收|催款',
    '收款是借款、赠与还是其他往来？有哪些双方确认的记录？',
  ],
  [
    '劳动争议',
    '工资|辞退|加班|劳动|社保|解雇',
    '劳动合同',
    '用工关系|劳动合同|入职|工牌,工资记录|工资|流水,工时与离职|考勤|辞退|解除|离职',
    '实际用工主体是谁？工时、工资基数和解除经过能否相互印证？',
  ],
  [
    '离婚与抚养',
    '离婚|夫妻|抚养|婚姻',
    '离婚',
    '关系证明|结婚|婚姻,财产债务|房产|财产|贷款,抚养情况|抚养|子女|孩子',
    '财产来源及取得时间如何证明？子女实际由谁照护？',
  ],
  [
    '交通事故',
    '车祸|交通事故|撞车|肇事|车险',
    '交通事故',
    '事故经过|认定书|现场|监控,损失资料|病历|发票|维修,保险情况|保单|保险',
    '事故时间、责任认定与各项损失的凭据是否一致？',
  ],
  [
    '消费维权',
    '退货|退款|消费者|假货|网购|购物',
    '消费者',
    '交易凭证|订单|付款,商品问题|瑕疵|质量|检测|照片,沟通经过|客服|投诉|退款',
    '销售方作过什么承诺？商品现状和交付时是否一致？',
  ],
  [
    '合同履行',
    '合同|交货|违约|货款|履行',
    '违约',
    '约定内容|合同|协议,实际履行|交付|签收|验收|付款,违约情况|逾期|催告|违约',
    '履约先后顺序如何约定？对方可能提出哪些履行抗辩？',
  ],
  [
    '房屋租赁',
    '租房|押金|出租|租金|租赁',
    '房屋租赁',
    '租赁约定|租赁|租约,付款记录|租金|押金,交接记录|交接|退租|交房',
    '交房状态、退租时间及押金扣款依据如何证明？',
  ],
  [
    '知识产权',
    '商标|著作权|专利|侵权作品',
    '知识产权',
    '权属材料|权利证书|登记|授权,行为记录|网页|取证|截图,损失材料|销量|许可费|发票',
    '权利范围与被指行为如何对应？是否存在授权或在先使用？',
  ],
  [
    '一般争议',
    '',
    '',
    '主体关系|双方|当事人,事实经过|记录|协议,损失凭据|支付|损失|发票',
    '双方认可哪些事实？哪些事实存在争议？',
  ],
]
export function classify(text) {
  return (
    scenes
      .filter((s) => s[1] && new RegExp(s[1]).test(text))
      .sort(
        (a, b) =>
          b[1].split('|').filter((w) => text.includes(w)).length -
          a[1].split('|').filter((w) => text.includes(w)).length,
      )[0] || scenes.at(-1)
  )
}
export function checklist(scene, files) {
  return scene[3].split(',').map((line) => {
    const [label, ...terms] = line.split('|')
    return {
      label,
      ids: files.flatMap((f, i) =>
        terms.some((t) => (f.name + f.text + f.purpose).includes(t)) ? [i + 1] : [],
      ),
    }
  })
}
export function timeline(files) {
  const events = []
  files.forEach((file, i) => {
    for (const m of file.text.matchAll(
      /(?<!\d)((?:19|20)\d{2})\s*[年.\/-]\s*(\d{1,2})\s*[月.\/-]\s*(\d{1,2})日?(?!\d|-\d{3}-\d{3})/g,
    )) {
      const [, y, mo, d] = m
      const date = [y, mo.padStart(2, '0'), d.padStart(2, '0')].join('-')
      if (new Date(Date.UTC(+y, mo - 1, +d)).toISOString().slice(0, 10) !== date) continue
      const start = Math.max(0, m.index - 30)
      events.push({ date, id: i + 1, quote: file.text.slice(start, m.index + 95).trim() })
      if (events.length >= 2000) break
    }
  })
  return events.sort((a, b) => a.date.localeCompare(b.date))
}
export function redact(s) {
  return s
    .replace(/(?<!\d)\d{17}[0-9Xx](?!\d)/g, '[证件号]')
    .replace(/(?<!\d)1[3-9]\d{9}(?!\d)/g, '[手机]')
    .replace(/(?<!\d)\d{12,19}(?!\d)/g, '[长号码]')
    .replace(/[\w.+-]+@[\w.-]+\.[a-z]+/gi, '[邮箱]')
}
export function title(row) {
  return row.abstractText?.split('\n')[0] || row.causeName || '案例 ' + row.id
}
export function terms(text) {
  const words = [...new Intl.Segmenter('zh', { granularity: 'word' }).segment(text)]
    .filter((x) => x.isWordLike && x.segment.length >= 2 && !/^\d+$/.test(x.segment))
    .map((x) => x.segment)
  const scene = classify(text)
  return [
    ...new Set(
      [
        scene[2],
        ...words.filter(
          (w) =>
            !['如何', '应该', '怎么办', '对方', '我们', '已经', '没有', '自己', '需要', '可以'].includes(w),
        ),
      ].filter(Boolean),
    ),
  ].slice(0, 6)
}
export function rank(rows, query) {
  const words = terms(query)
  return rows
    .map((r) => {
      const fields = [title(r), r.causeName, r.keywords, r.focusPoints, r.abstractText]
      const hits = words.filter((w) => fields.some((f) => f?.includes(w)))
      const points = hits.reduce(
        (sum, w) => sum + fields.reduce((n, f, i) => n + (f?.includes(w) ? [5, 4, 3, 2, 1][i] : 0), 0),
        0,
      )
      return { ...r, hits, points }
    })
    .sort((a, b) => b.points - a.points || b.id - a.id)
}
export function fees(rows) {
  return (
    rows.reduce(
      (total, r) => total + Math.round((Number(r.minutes) * Math.round(Number(r.rate) * 100)) / 60),
      0,
    ) / 100
  )
}
export function directory(files) {
  let start = 1
  return files.map((f, i) => {
    const end = start + Math.max(1, Math.floor(Number(f.pages) || 1)) - 1
    const label = '证据 ' + (i + 1) + '　' + f.name + '　P' + start + (end === start ? '' : '–' + end)
    start = end + 1
    return label
  })
}
export function conflicts(text, names) {
  const clean = (s) =>
    s
      .normalize('NFKC')
      .replace(/[\s·，,。.（）()]/g, '')
      .toLowerCase()
  const keys = text
    .split(/[\n,，;；、]/)
    .map(clean)
    .filter((x) => x.length > 1)
  return names.filter((n) => {
    const k = clean(n)
    return k.length > 1 && keys.some((x) => x.includes(k) || k.includes(x))
  })
}
export function clauses(text) {
  return [
    '签约主体|甲方|乙方|委托人',
    '金额及支付|元|价款|付款',
    '履行期限|期限|日前|工作日',
    '交付验收|交付|验收',
    '违约责任|违约|赔偿',
    '解除条件|解除|终止',
    '争议解决|仲裁|法院',
    '保密义务|保密|秘密',
  ].map((rule) => {
    const [label, ...keys] = rule.split('|')
    return {
      label,
      excerpt: text
        .split(/[。；\n]/)
        .find((l) => keys.some((k) => l.includes(k)))
        ?.trim()
        .slice(0, 300),
    }
  })
}
