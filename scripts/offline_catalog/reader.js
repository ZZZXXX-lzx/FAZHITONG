'use strict'

const $ = (id) => document.getElementById(id)
const main = document.querySelector('main')
const narrow = matchMedia('(max-width: 800px)')
const data = JSON.parse($('data').textContent)
$('data').remove()
const fmt = (n) => n.toLocaleString('zh-CN')
const normalize = (s) => String(s).normalize('NFKC').toLowerCase().trim()
  .replace(/指导性?案例\s*第?\s*(\d+)\s*号/g, '指导案例$1号')
  .replace(/检例\s*第?\s*(\d+)\s*号/g, '检例第$1号')
const tokens = (s) => normalize(s).split(/[\s,，;；、]+/).filter(Boolean)
const hasText = (haystack, words) => words.every((word) => haystack.includes(word))
const PAGE_SIZE = 20
const groups = { laws: [], cases: [], links: [], reviews: [] }
const state = {}
const editions = new Map()
const batches = new Map()
const lawsByName = new Map()
const casesByArticle = new Map()
const shortName = (name) => name.replace(/^中华人民共和国/, '').replaceAll('〈', '《').replaceAll('〉', '》')
const citationKey = (title, key) => shortName(title) + '|' + key
const numerals = Object.fromEntries(Object.entries(data.numerals).map(([label, n]) => [n, label]))
const examples = {
  laws: ['民法典第577条', '劳动合同法', '公司法'],
  cases: ['指导案例237号', '检例第262号', '劳动合同法第7条'],
  reviews: ['停车场', '正文异常', '旧版 Word'],
  links: ['金融纠纷', '知识产权', '第六十四批']
}
const primary = ['中华人民共和国民法典', '中华人民共和国刑法', '中华人民共和国公司法', '中华人民共和国劳动合同法']
const rank = (r) => {
  const index = primary.indexOf(r.name)
  return index === -1 ? primary.length : index
}
const recent = (a, b) => b.when.localeCompare(a.when) || a.id - b.id
const counterpart = (r) => [r.kind, r.name, r.kind === '地方性法规' ? r.note : ''].join('\t')
const filters = ['term', 'kind', 'year', 'change']
let group = 'laws'
let results = []
let page = 1
let current
let searchId = 0
let readId = 0
let lastQuery = {}
let trail = []
let readingQuery = {}

function node(tag, text, cls) {
  const el = document.createElement(tag)
  if (text !== undefined) el.textContent = text
  if (cls) el.className = cls
  return el
}

function button(text, action, cls = 'link') {
  const el = node('button', text, cls)
  el.type = 'button'
  el.onclick = action
  return el
}

function link(label, url) {
  const el = node('a', label + ' ↗')
  el.href = url
  el.target = '_blank'
  el.rel = 'noreferrer noopener'
  return el
}

function highlighted(text, term) {
  const fragment = document.createDocumentFragment()
  if (!term) {
    fragment.append(text)
    return fragment
  }
  let start = 0
  for (let match = text.indexOf(term); match !== -1; match = text.indexOf(term, start)) {
    fragment.append(text.slice(start, match), node('mark', term))
    start = match + term.length
  }
  fragment.append(text.slice(start))
  return fragment
}

function buildIndex() {
  data.rows.push(...data.reviews)
  for (const [id, row] of data.rows.entries()) {
    row.id = id
    row.index = normalize([row.name, row.kind, row.note, row.subject, row.when].join(' '))
    if (row.topic && data.topics[row.url]) {
      row.topicIndex = data.topics[row.url].map(item => normalize(Array.isArray(item) ? item.join(' ') : item))
    }
    groups[row.group].push(row)
    if (row.group === 'laws') {
      const key = counterpart(row)
      if (!editions.has(key)) editions.set(key, [])
      editions.get(key).push(row)
      const title = shortName(row.name)
      if (!lawsByName.has(title)) lawsByName.set(title, [])
      lawsByName.get(title).push(row)
    }
    if (row.group === 'cases') {
      for (const [title, number] of row.refs) {
        const key = citationKey(title, number)
        if (!casesByArticle.has(key)) casesByArticle.set(key, [])
        casesByArticle.get(key).push(row)
      }
    }
    if (row.group === 'links') {
      for (const child of row.children) batches.set(child, row)
    }
  }
  for (const list of [...editions.values(), ...lawsByName.values(), ...casesByArticle.values()]) list.sort(recent)
  groups.laws.sort((a, b) => rank(a) - rank(b) || recent(a, b))
  groups.cases.sort(recent)
  groups.links.sort(recent)
}

function number(raw) {
  if (/^\d+$/.test(raw)) return Number(raw)
  return data.numerals[raw.replaceAll('〇', '零').replaceAll('两', '二')]
}

// Treat a trailing 2022 as a year unless it is explicitly an article.
function articleQuery(text, within = false) {
  const s = normalize(text).replace(/[《》]/g, '')
  const shorthand = !within && s.match(/^(.+?)\s*第?\s*(\d{1,4})$/)
  const match = s.match(/^(.*?)\s*第?\s*([0-9一二三四五六七八九十百千零〇两]+)\s*条(?:之([0-9一二三四五六七八九十百千零〇两]+))?(?:第[0-9一二三四五六七八九十百千零〇两]+款)?(?:第[0-9一二三四五六七八九十百千零〇两]+项)?$/)
    || (within && s.match(/^()(\d+)(?:之(\d+))?$/))
    || (shorthand && !/^(?:19|20)\d\d$/.test(shorthand[2]) && (lawsByName.has(shortName(shorthand[1].trim()))
      || (group === 'laws' && procedureNames(shorthand[1].trim()))) && shorthand)
  if (!match) return { text: s }
  const index = number(match[2])
  const extra = match[3] && number(match[3])
  if (!index || (match[3] && !extra)) return { text: s }
  return { text: match[1].trim(), key: index + (extra ? '-' + extra : ''), label: match[0].slice(match[1].length).trim() }
}

function articleIndex(row, key) {
  if (row.keys) return row.keys.indexOf(key)
  const n = Number(key)
  return n > 0 && n <= row.count ? n - 1 : -1
}

// Avoid creating an array of individual characters for every compressed block.
function decodeBlock(encoded) {
  if (typeof Uint8Array.fromBase64 === 'function') return Uint8Array.fromBase64(encoded)
  const raw = atob(encoded)
  const bytes = new Uint8Array(raw.length)
  for (let i = 0; i < bytes.length; i++) bytes[i] = raw.charCodeAt(i)
  return bytes
}

const cache = new Map()
async function part(id) {
  if (!cache.has(id)) {
    const bytes = decodeBlock($('part' + id).textContent)
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))
    const reading = new Response(stream).json()
    cache.set(id, reading)
    if (cache.size > 5) cache.delete(cache.keys().next().value)
    try {
      return await reading
    } catch (err) {
      if (cache.get(id) === reading) cache.delete(id)
      throw err
    }
  }
  return cache.get(id)
}

async function body(row) {
  const records = await part(Math.floor(row.id / data.partSize))
  return records[row.id % data.partSize]
}

function meta(row) {
  const line = node('div', undefined, 'meta')
  line.append(node('span', row.kind, 'type'), node('span', row.when))
  if (row.added) line.append(node('span', row.group === 'links' ? '新增索引' : '新增', 'extra'))
  if (row.repaired) line.append(node('span', '补齐 ' + row.repaired + ' 条', 'fix'))
  return line
}

function description(row) {
  if (row.group === 'laws') {
    const size = row.count ? fmt(row.count) + ' 条' : row.status === '条约索引' ? '条约索引' : '整篇收录'
    return [size, row.note].filter(Boolean).join(' · ')
  }
  if (row.group === 'links') {
    if (row.topic) return row.note + ' · ' + row.topicCount + ' 项'
    return row.children.length ? '关联 ' + row.children.length + ' 篇案例' : row.note || '仅提供官方原文链接'
  }
  return [row.subject, row.note].filter(Boolean).join(' · ')
}

function setBusy(busy) {
  $('stop').hidden = !busy
  $('download').disabled = busy || !results.length
  $('catalog').setAttribute('aria-busy', String(busy))
  $('results').inert = busy
  $('paging').inert = busy
}

async function scan(rows, words, task) {
  const hits = new Set()
  const parts = new Map()
  for (const row of rows) {
    if (hasText(row.index, words)) {
      hits.add(row.id)
      continue
    }
    const key = Math.floor(row.id / data.partSize)
    if (!parts.has(key)) parts.set(key, [])
    parts.get(key).push(row)
  }
  let count = 0
  for (const [key, candidates] of parts) {
    if (task !== searchId) return []
    const batch = await part(key)
    if (task !== searchId) return []
    for (const row of candidates) {
      const item = batch[row.id % data.partSize]
      const text = item.articles
        ? item.articles.map(([label, content]) => label + content).join('\n') + '\n' + item.content
        : Object.values(item).join('\n')
      if (hasText(row.index + '\n' + normalize(text), words)) hits.add(row.id)
    }
    $('total').textContent = '检索正文 ' + Math.floor(++count * 100 / parts.size) + '%'
  }
  return rows.filter((r) => hits.has(r.id))
}

function rangeText() {
  if (!results.length) return '未找到匹配资料'
  return '共 ' + fmt(results.length) + ' ' + ({ laws: '份资料', cases: '个案例', links: '条原文', reviews: '项待核法规' })[group]
}

function stopSearch() {
  ++searchId
  setBusy(false)
  $('total').textContent = '已停止，保留上次结果'
  restoreFilters(state[group])
}

function readFilters() {
  const values = { full: $('full').checked, criteria: { ...criteria } }
  for (const name of filters) values[name] = $(name).value
  return values
}

function restoreFilters(values = {}) {
  useCriteria(values.criteria)
  for (const name of filters) $(name).value = values[name] || ''
  $('full').checked = Boolean(values.full)
}

function inScope(r, query, words, values) {
  if (r.group === 'reviews' && values.change && r.note !== values.change) return false
  if (values.kind && r.kind !== values.kind) return false
  if (values.year && !r.when.startsWith(values.year)) return false
  if (values.change === 'new' && !r.added) return false
  if (values.change === 'fix' && !r.repaired) return false
  if (values.change === 'batches' && !r.batch) return false
  if (values.change === 'practice' && r.topicKind !== 'practice') return false
  if (values.change === 'ip' && r.topicKind !== 'ip') return false
  if (values.change === 'original' && !r.review) return false
  if (values.change === 'listed' && r.batch) return false
  if (values.change === 'connected' && !r.children?.length) return false
  if (values.change === 'numbered' && !r.count) return false
  return matchesCriteria(r, query, words, values.criteria)
}

function suggestInterpretation(query, values) {
  if (!query.related || !['', '法律', '司法解释'].includes(values.kind)) return false
  const rows = lawsByName.get(query.relatedTitle) || []
  return rows.some(r => articleIndex(r, query.key) !== -1 &&
    inScope(r, { exactLaw: query.relatedTitle }, [query.relatedTitle], { ...values, kind: '司法解释' }))
}

async function search(firstPage = 1) {
  const task = ++searchId
  const values = readFilters()
  const query = directoryQuery(values.term)
  const cited = group === 'cases' && query.key
  const words = tokens(query.text)
  let list = groups[group].filter((r) => {
    if (!inScope(r, query, words, values)) return false
    if (cited) {
      return r.refs.some(([name, key]) => key === query.key && (!query.text || shortName(query.text) === normalize(name)))
    }
    return !query.key || articleIndex(r, query.key) !== -1
  })
  if (words.length && values.full && group !== 'links' && group !== 'reviews' && data.full && !query.key) {
    setBusy(true)
    try {
      list = await scan(list, words, task)
    } catch {
      if (task !== searchId) return
      stopSearch()
      $('total').textContent = '正文读取失败。可取消“检索正文”后重试'
      return
    }
    if (task !== searchId) return
  } else if (!cited) {
    list = list.filter((r) => hasText(r.index, words) || r.topicIndex?.some(text =>
      words.every(word => r.index.includes(word) || text.includes(word))))
  }
  // Match an exact or short national law name before references to it in other titles.
  if (query.text) {
    const score = (r) => {
      const name = normalize(r.name)
      return name === query.text || name === '中华人民共和国' + query.text ? 0
        : name.startsWith(query.text) ? 1 : name.includes(query.text) ? 2 : 3
    }
    list.sort((a, b) => score(a) - score(b))
  }
  results = list
  lastQuery = { ...query, full: values.full }
  state[group] = { ...values, results, query: lastQuery }
  setBusy(false)
  showPage(firstPage)
}

function showPage(nextPage) {
  const total = Math.max(1, Math.ceil(results.length / PAGE_SIZE))
  page = Math.min(total, Math.max(1, Math.trunc(nextPage) || 1))
  state[group].page = page
  $('page').max = total
  $('page').value = page
  $('pages').textContent = total
  $('previous').disabled = page === 1
  $('next').disabled = page === total
  $('paging').hidden = results.length === 0
  $('total').textContent = rangeText()
  const list = $('results')
  const visible = results.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE)
  list.replaceChildren()
  list.scrollTop = 0
  goBackToList()
  if (!visible.length) {
    ++readId
    current = null
    const message = node('p', '请缩短关键词、调整年份或重置筛选。', 'blank')
    const saved = state[group]
    if (group === 'laws' && suggestInterpretation(lastQuery, saved)) {
      message.textContent = '法律和司法解释分别编号。所收司法解释中有该条。'
      message.append(button('查找' + lastQuery.related, () => {
        restoreFilters({ ...saved, kind: '司法解释', term: saved.query.related })
        search()
      }, 'suggestion'))
    }
    if (group === 'laws' && lastQuery.text && groups.reviews.some(r => hasText(normalize(r.name), tokens(lastQuery.text)))) {
      message.textContent = '待核法规中有匹配标题，正文尚未收录。'
      message.append(button('查看待核法规', () => {
        switchGroup('reviews')
        restoreFilters({ term: saved.query.text })
        search()
      }, 'suggestion'))
    }
    list.append(message)
    $('detail').replaceChildren(node('p', '当前条件下没有匹配资料。', 'blank'))
    $('kindName').textContent = ''
    return
  }
  for (const row of visible) {
    const entry = button('', () => openRecord(row, true), 'row')
    const name = node('strong')
    name.append(highlighted(row.name, lastQuery.text))
    entry.dataset.id = row.id
    entry.append(meta(row), name, node('div', description(row), 'info'))
    list.append(entry)
  }
  openRecord(visible[0])
}

function switchGroup(name) {
  ++searchId
  group = name
  const items = groups[group]
  for (const btn of document.querySelectorAll('[data-group]')) {
    btn.setAttribute('aria-pressed', String(btn.dataset.group === group))
  }
  const kind = $('kind')
  const year = $('year')
  kind.replaceChildren(new Option(group === 'laws' ? '全部类型' : '全部来源', ''))
  for (const type of new Set(items.map((r) => r.kind))) kind.add(new Option(type, type))
  year.replaceChildren(new Option('全部年份', ''))
  for (const value of [...new Set(items.map((r) => r.when.slice(0, 4)))].sort().reverse()) {
    year.add(new Option(value, value))
  }
  const change = $('change')
  const pending = group === 'reviews'
  year.hidden = pending
  change.setAttribute('aria-label', pending ? '复核原因' : '收录情况')
  change.replaceChildren(new Option(pending ? '全部原因' : '全部收录', ''))
  if (pending) {
    for (const reason of new Set(items.map(r => r.note))) change.add(new Option(reason, reason))
  }
  if (data.base && items.some((r) => r.added)) {
    change.add(new Option(group === 'links' ? '新增索引' : '新增资料', 'new'))
  }
  if (group === 'laws') {
    change.add(new Option('补齐末条', 'fix'))
    change.add(new Option('按条收录', 'numbered'))
  } else if (group === 'links') {
    change.add(new Option('发布批次', 'batches'))
    change.add(new Option('关联案例', 'connected'))
    change.add(new Option('法院实务专题', 'practice'))
    change.add(new Option('知识产权专题', 'ip'))
    change.add(new Option('仅有批次原文', 'original'))
    change.add(new Option('单篇原文链接', 'listed'))
  }
  change.hidden = change.options.length < 2
  change.parentElement.classList.toggle('short', pending || change.hidden)
  $('advanced').hidden = pending || group === 'links'
  $('fullLabel').hidden = !data.full || pending || group === 'links'
  $('term').placeholder = { laws: '法规名称、条号或机关', cases: '案例编号、案名、案由或法院', reviews: '标题、来源或复核原因', links: data.full ? '原文标题、专题内容、来源或年份' : '原文标题、来源或年份' }[group]
  $('examples').replaceChildren(...examples[group].map((term) => button(term, () => {
    restoreFilters({ term })
    search()
  })))
  const saved = state[group] || {}
  restoreFilters(saved)
  if (saved.results) {
    results = saved.results
    lastQuery = saved.query
    setBusy(false)
    showPage(saved.page)
  } else {
    search()
  }
}

function csv(value) {
  const text = String(value ?? '')
  const protectedText = /^[\s\u0000-\u001f]*[=+\-@＝＋－＠]/.test(text) ? "'" + text : text
  return '"' + protectedText.replaceAll('"', '""') + '"'
}

function download() {
  if (!results.length || !$('stop').hidden) return
  const lines = [['标题','类型','发布日或案例年份','机关、案由或备注','编号正文数','版本标注','本包补齐条数','与基线相比','关联案例数','原文网址']]
  if (group === 'reviews') lines[0] = ['标题','来源','复核原因','说明','原文网址']
  for (const row of results) {
    if (group === 'reviews') {
      lines.push([row.name,row.kind,row.note,row.explanation,row.url])
      continue
    }
    lines.push([row.name,row.kind,row.when,row.note,row.count,row.status,row.repaired,
      data.base ? (row.added ? '新增' : '原有') : '',row.children?.length,row.url])
  }
  const content = lines.map((line) => line.map(csv).join(',')).join('\r\n')
  const href = URL.createObjectURL(new Blob(['\uFEFF',content], {type:'text/csv;charset=utf-8'}))
  const anchor = node('a')
  anchor.href = href
  anchor.download = '法智通-' + ({ laws:'法规', cases:'案例', links:'原文', reviews:'待核法规' })[group] + '目录-' + data.snapshot + '.csv'
  document.body.append(anchor)
  anchor.click()
  anchor.remove()
  setTimeout(() => URL.revokeObjectURL(href), 15000)
}

function about() {
  const { laws, cases, links } = groups
  const count = (rows) => fmt(rows.length)
  const articles = fmt(laws.reduce((n, r) => n + r.count, 0))
  const both = laws.filter((r) => r.added && r.repaired)
  const details = [
    '资料截至 ' + data.snapshot + '。本文件在设备上检索，不会自动联网。打开官方原文需要网络，本机检索需要法智通服务。',
    '按版本收录 ' + count(laws) + ' 份法规等资料，含 ' + articles + ' 条编号正文。整篇正文和条约索引另按份计。版本标注以资料包为准，请按地区、时间核对官方原文。',
    '可在“更多筛选”按机关或收录版本查询，也可输入“机关：邯郸 排水”。篇内查找支持“577-580、585”以及“第一百三十三条之一”。不同版本的同号条文可能内容不同，请结合原文核对。',
    '引用线索按案例中的书名号、条号和成文名称匹配。可能有遗漏，同名版本请按时间核实。篇内查找会匹配任一输入词，目录检索会匹配全部输入词。',
    '公开案例 ' + count(cases) + ' 个，原文索引 ' + count(links) + ' 条，其中 ' + count(links.filter((r) => r.batch)) + ' 条为发布批次。索引不重复计入案例数。'
  ]
  details.push('待复核原文 ' + fmt(data.reviewCount) + ' 项，其中待核法规 ' + count(groups.reviews)
    + ' 项，另有案例来源 ' + fmt(data.reviewCount - groups.reviews.length) + ' 项。待核法规不计入已收录资料。')
  const topicRows = links.filter(r => r.topic)
  if (topicRows.length) {
    const total = topicRows.reduce((sum,r) => sum + r.topicCount, 0)
    details.push('其中 ' + count(topicRows) + ' 批已归入专题，共 ' + fmt(total) + ' 项实务材料、案件目录及报告摘要。'
      + (data.full ? '可在原文索引检索专题内容或按批次阅读。' : '请用完整版查阅专题内容。'))
  }
  if (data.base) {
    const baseline = data.baseCounts?.length === 2
      ? fmt(data.baseCounts[0]) + ' 份法规、' + fmt(data.baseCounts[1]) + ' 个公开案例' : data.base
    details.push('与基准资料包（' + baseline + '）相比，新增 ' + count(laws.filter((r) => r.added))
     + ' 份法规、' + count(cases.filter((r) => r.added)) + ' 个公开案例和 ' + count(links.filter((r) => r.added)) + ' 条索引。')
  }
  const repaired = laws.filter((r) => r.repaired)
  if (repaired.length) {
    details.push('本包 ' + count(repaired) + ' 份法规包含末条补录。'
      + (both.length ? '其中 ' + count(both) + ' 份也在新增资料内，统计有重叠。' : ''))
  }
  $('explain').replaceChildren(...details.map((text) => node('p', text)))
  $('coverage').showModal()
}

buildIndex()
attachCriteria()
if (!data.full) {
  document.title = '法智通 · 离线目录'
  $('brand').textContent = '离线目录'
}
$('stamp').textContent = '资料截至 ' + data.snapshot
$('search').onsubmit = (event) => { event.preventDefault(); search() }
$('stop').onclick = stopSearch
$('download').onclick = download
$('clear').onclick = () => { restoreFilters({}); search() }
$('about').onclick = about
$('dismiss').onclick = () => $('coverage').close()
$('back').onclick = back
for (const name of ['kind', 'year', 'change', 'full']) $(name).onchange = () => {
  if (name === 'full' && $('full').checked && criteria.titleOnly) useCriteria({ ...criteria, titleOnly:false })
  if (name === 'kind' && criteria.subject && $('kind').value !== '最高法指导性案例') useCriteria()
  search()
}
for (const btn of document.querySelectorAll('[data-group]')) {
  const name = btn.dataset.group
  btn.querySelector('span').textContent = fmt(groups[name].length)
  btn.onclick = () => switchGroup(name)
}
$('previous').onclick = () => showPage(page - 1)
$('next').onclick = () => showPage(page + 1)
$('page').onchange = () => showPage(Number($('page').value))
$('page').onkeydown = (event) => {
  if (event.key === 'Enter') { event.preventDefault(); showPage(Number($('page').value)) }
}
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && !$('coverage').open && !$('criteria').open && main.classList.contains('reading')) back()
})
narrow.addEventListener('change', () => {
  if (current) $('back').hidden = !narrow.matches && !trail.length
})
switchGroup(group)
