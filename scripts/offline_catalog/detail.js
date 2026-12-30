'use strict'

// Follow a batch, a case or a specific version without losing the list or its filters.
function follow(row, query = { text: '' }) {
  const scroll = $('detail').scrollTop
  const history = trail.slice(-19)
  history.push({ row: current, query: readingQuery, scroll })
  openRecord(row, true, history, query)
}

function labelFor(key) {
  const [n, extra] = key.split('-')
  return '第' + (numerals[n] || n) + '条' + (extra ? '之' + (numerals[extra] || extra) : '')
}

function disclosure(title) {
  const box = node('details', undefined, 'citations')
  box.append(node('summary', title), node('p', '按法规名称和条号匹配。请结合时间核实适用版本。', 'explain'))
  return box
}

function citedArticles(row) {
  const box = disclosure('查看引用条文 · ' + row.refs.length + ' 条线索')
  box.open = row.refs.length <= 4
  for (const [name, key] of row.refs) {
    const versions = (lawsByName.get(name) || []).filter((law) => articleIndex(law, key) >= 0)
    const label = name + ' ' + labelFor(key)
    if (!versions.length) {
      box.append(node('span', label + ' · 未匹配到条文', 'unlinked'))
      continue
    }
    for (const law of versions) {
      const text = label + ' · ' + law.when + (versions.length > 1 && law.status === '历史版本' ? ' 历史版本' : '')
      box.append(button(text, () => follow(law, { text: name, key }), 'citation'))
    }
  }
  return box
}

function referenceCases(related, key) {
  const box = disclosure('查看引用' + labelFor(key) + '的案例 · ' + related.length + ' 篇')
  for (const item of related) {
    box.append(button(item.name, () => {
      readingQuery = { text: current.name, key }
      follow(item)
    }, 'citation'))
  }
  return box
}

function goBackToList() {
  main.classList.remove('reading')
  trail = []
}

function back() {
  if (trail.length) {
    const { row, query, scroll } = trail[trail.length - 1]
    openRecord(row, true, trail.slice(0, -1), query, scroll)
    return
  }
  goBackToList()
  const entry = $('results').querySelector('[aria-current=true]') || $('results').querySelector('button')
  entry?.focus({ preventScroll: true })
  entry?.scrollIntoView({ block: 'nearest' })
}

function controls(row, container, initial) {
  const form = node('form', undefined, 'find')
  const field = node('input')
  field.type = 'search'
  field.setAttribute('aria-label', '在本篇查找')
  field.maxLength = 160
  field.placeholder = row.count ? '查正文或条号，如 577-580、585' : '在本篇查找文字'
  field.value = initial
  const submit = node('button', '查找')
  submit.type = 'submit'
  const clear = button('清除', () => { field.value = ''; form.requestSubmit() })
  form.append(field, submit, clear)
  const info = node('div', undefined, 'explain')
  info.setAttribute('role', 'status')
  const output = node('div')
  container.append(form, info, output)
  return { form, field, info, output }
}

function revealResults(container, form) {
  // On small screens a long header can leave the selected article below the viewport.
  container.scrollTop = 0
  if (container.clientHeight && container.clientHeight < 670) {
    const comparison = container.querySelector('.comparison')
    const anchor = comparison && container.clientHeight > 395 ? comparison : form
    container.scrollTop = Math.max(0, anchor.getBoundingClientRect().top - container.getBoundingClientRect().top - 6)
  }
}

function showArticles(row, articles, container) {
  const key = readingQuery.key
  const number = key && key.includes('-') ? labelFor(key) : key
  const initial = readingQuery.within ?? (number || (readingQuery.full && !hasText(row.index, tokens(readingQuery.text)) ? readingQuery.text : ''))
  const ui = controls(row, container, initial)
  const { form, field, info, output } = ui
  const size = 40
  const keys = articles.map((_, i) => recordKey(row, i))
  const compare = comparisonControl(row, articles, ui, render)
  let firstRender = true
  function render(start = 0) {
    if (compare?.busy) return
    const term = field.value.trim()
    readingQuery = { ...readingQuery, within: term }
    const reveal = !firstRender
    firstRender = false
    if (compare?.sides) {
      compareArticles(compare.sides, ui, compare.only.checked, start, render)
      revealResults(container, form)
      return
    }
    const query = withinQuery(term, keys)
    const index = query.key && articleIndex(row, query.key)
    const hits = term ? articles.filter(([label, content], i) => {
      if (query.keys) return query.keys.has(keys[i])
      return query.words.some((word) => normalize(label + content).includes(word))
    }) : articles
    output.replaceChildren()
    info.textContent = term ? '找到 ' + fmt(hits.length) + ' 条，共 ' + fmt(articles.length) + ' 条'
      : '共 ' + fmt(articles.length) + ' 条，当前第 ' + (start + 1) + ' 至 ' + Math.min(hits.length, start + size) + ' 条'
    if (query.key && index >= 0) {
      const context = button('查看前后条文', () => {
        field.value = ''
        render(Math.max(0, index - 2))
      })
      output.append(context)
      const related = casesByArticle.get(citationKey(row.name, query.key)) || []
      if (related.length) output.append(referenceCases(related, query.key))
    }
    if (!hits.length) output.append(node('p', query.error ? invalidRange : '该版本未匹配到条文。可清除篇内查找或选择其他版本。', 'note'))
    for (const [label, content] of hits.slice(start, start + size)) {
      const block = node('section', undefined, 'law')
      const text = node('p', undefined, 'prose')
      text.append(highlighted(content, query.keys ? '' : term))
      block.append(node('b', label), text)
      if (!query.key) {
        const article = articleQuery(label, true).key
        const related = casesByArticle.get(citationKey(row.name, article))
        if (related?.length) block.append(referenceCases(related, article))
      }
      output.append(block)
    }
    articlePager(output, start, size, hits.length, render)
    if (reveal) revealResults(container, form)
  }
  form.onsubmit = (event) => { event.preventDefault(); render() }
  field.addEventListener('search', () => { if (!field.value) render() })
  render()
}

function showText(row, record, container) {
  const blocks = row.group === 'cases' ? [
    ['案情摘要', record.abstract.split('\n').slice(1).join('\n')],
    ['要点', record.focus_points], ['相关依据', record.judgment_basis],
    ['处理结果', record.judgment_result], ['收录正文', record.full_text]
  ] : [[row.status === '条约索引' ? '条约信息' : '收录正文', record.content]]
  const initial = readingQuery.full && !readingQuery.key && !hasText(row.index, tokens(readingQuery.text)) ? readingQuery.text : ''
  const { form, field, info, output } = controls(row, container, initial)
  function render() {
    const term = field.value.trim()
    const words = tokens(term)
    const seen = new Set()
    output.replaceChildren()
    let count = 0
    for (const [title, content] of blocks) {
      if (!content || seen.has(content)) continue
      seen.add(content)
      const lines = content.split('\n').filter((line) => line.trim()
        && (!term || words.some((word) => normalize(line).includes(word))))
      if (!lines.length) continue
      output.append(node('h3', title))
      for (const line of lines) {
        const p = node('p', undefined, 'prose')
        p.append(highlighted(line, term))
        output.append(p)
        count++
      }
    }
    info.textContent = term ? '命中 ' + count + ' 个段落，可清除查找以阅读上下文' : ''
    if (!count) output.append(node('p', '本篇没有匹配的段落。', 'note'))
  }
  form.onsubmit = (event) => { event.preventDefault(); render(); form.scrollIntoView({block:'start'}) }
  field.addEventListener('search', () => { if (!field.value) render() })
  render()
}

function showTopic(row, container) {
  const items = data.topics[row.url]
  const label = row.note.replace(/^已收/, '')
  container.append(node('h3', label + ' · ' + row.topicCount + ' 项'))
  if (!items) {
    container.append(node('p', '本文件为精简目录。请在完整离线资料库查阅本批专题内容。', 'note'))
    return
  }
  const tools = node('div', undefined, 'topic-find')
  const field = node('input')
  field.type = 'search'
  field.placeholder = '在本批专题中查找'
  field.setAttribute('aria-label', field.placeholder)
  field.maxLength = 160
  field.value = tokens(readingQuery?.text || '').filter(w => !row.index.includes(w)).join(' ')
  const status = node('span')
  status.setAttribute('role', 'status')
  const list = node('div', undefined, 'topic-list')
  function render() {
    const words = tokens(field.value)
    list.replaceChildren()
    for (const [index, item] of items.entries()) {
      if (!hasText(row.topicIndex[index], words)) continue
      if (row.topicKind === 'practice') {
        const [title, kind, org, ref, body] = item
        const box = node('details')
        const summary = node('summary', (ref ? ref + ' · ' : '') + title)
        const content = node('div', undefined, 'topic-body')
        content.append(highlighted(body, words[0]))
        box.append(summary, node('div', kind + ' · ' + org, 'explain'), content)
        list.append(box)
      } else {
        const entry = node('p')
        entry.append(node('b', '第 ' + (index + 1) + ' 项　'), highlighted(item, words[0]))
        list.append(entry)
      }
    }
    status.textContent = '匹配 ' + list.childElementCount + ' 项'
    if (!list.childElementCount) list.append(node('p', '本批中没有匹配项，试试缩短关键词。', 'note'))
    else if (list.childElementCount === 1 && row.topicKind === 'practice') list.firstElementChild.open = true
  }
  field.oninput = render
  tools.append(field, status)
  container.append(node('p', '专题资料单独收录，不计入裁判案例数量。', 'explain'), tools, list)
  render()
}

function showBatch(row, container) {
  if (row.topic) return showTopic(row, container)
  if (row.children.length) {
    container.append(node('h3', '本批已收录 ' + row.children.length + ' 篇案例'))
    for (const id of row.children) {
      const item = data.rows[id]
      container.append(button(item.name, () => follow(item), 'result-link'))
    }
  } else {
    const message = row.review ? '本批案例拆分结果待复核，未计入已收录案例。'
      : row.batch ? '本批目前没有可对应的案例。' : '这条索引仅提供官方发布页。'
    container.append(node('p', message + '联网后可查看官方原文。', 'note'))
  }
}

function actions(row) {
  const tools = node('div', undefined, 'tools')
  if (row.group === 'laws') {
    const versions = editions.get(counterpart(row))
    if (versions.length > 1) {
      const select = node('select')
      select.setAttribute('aria-label', '切换收录版本')
      for (const version of versions) select.add(new Option(version.when + ' · ' + version.status, version.id))
      select.value = row.id
      select.onchange = () => follow(data.rows[Number(select.value)], readingQuery)
      tools.append(select)
    }
  }
  if (row.group === 'cases' && batches.has(row.id) && trail.at(-1)?.row !== batches.get(row.id)) {
    tools.append(button('查看发布批次', () => follow(batches.get(row.id))))
  }
  if (row.group !== 'links') {
    const base = row.group === 'cases' ? '/cases?keyword=' : '/regulations?titleOnly=true&keyword='
    tools.append(link('本机检索', 'http://127.0.0.1:3000' + base + encodeURIComponent(row.name)))
  }
  tools.append(link('官方原文', row.url))
  return tools
}

async function openRecord(row, explicit = false, history = [], query = lastQuery, scroll = 0) {
  const task = ++readId
  current = row
  readingQuery = query
  trail = history
  const parent = trail.at(-1)?.row
  if (explicit) main.classList.add('reading')
  for (const entry of $('results').children) entry.setAttribute('aria-current', String(entry.dataset.id === String(row.id)))
  $('back').hidden = !narrow.matches && !parent
  const names = { laws: '原条文', cases: '案例', links: '发布批次' }
  $('back').textContent = '← 返回' + (parent ? names[parent.group] : '目录')
  $('kindName').textContent = row.kind
  const target = $('detail')
  target.replaceChildren(node('h2', row.name), meta(row))
  if (row.group === 'laws') {
    const label = row.status === '条约索引' ? '对我国生效' : row.kind === '国际条约' ? '国际生效' : '施行'
    const dates = row.effective ? label + ' ' + row.effective : ''
    const facts = [row.note, dates, row.status].filter(Boolean)
    target.append(node('p', facts.join('　·　'), 'explain'))
  }
  if (row.group === 'cases') {
    target.append(node('p', [row.subject, row.note, '年份按资料收录字段显示'].filter(Boolean).join('　·　'), 'explain'))
  }
  if (row.group === 'reviews') {
    target.append(node('p', row.note, 'note'),
      node('p', row.explanation + '本版本未收录正文。查看官方原件需要联网。', 'explain'),
      link('官方原文', row.url))
    target.scrollTop = 0
    if (explicit) target.focus({ preventScroll: true })
    return
  }
  target.append(actions(row))
  target.scrollTop = 0
  if (explicit) target.focus({ preventScroll: true })
  if (row.group === 'links') {
    showBatch(row, target)
    target.scrollTop = scroll
    return
  }
  if (row.group === 'cases' && row.refs.length) target.append(citedArticles(row))
  if (!data.full) {
    target.append(node('p', '本文件为精简目录。阅读正文请打开完整离线资料库，或使用本机检索和官方原文。', 'note'))
    return
  }
  const loading = node('p', '正在读取本地正文…', 'explain')
  target.append(loading)
  try {
    const record = await body(row)
    if (task !== readId) return
    loading.remove()
    if (row.count) showArticles(row, record.articles, target)
    else showText(row, record, target)
    target.scrollTop = scroll
    if (explicit && !scroll && row.count && query.key) revealResults(target, target.querySelector('.find'))
  } catch {
    if (task !== readId) return
    loading.textContent = '正文暂时无法解压。请确认文件完整，并用支持 gzip 解压的浏览器打开。'
    target.append(button('重试读取', () => openRecord(row, true, history, query, scroll)))
  }
}
