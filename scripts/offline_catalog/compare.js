'use strict'

const recordKey = (row, index) => row.keys ? row.keys[index] : String(index + 1)

function orderKeys(a, b) {
  const [n1, extra1 = 0] = a.split('-').map(Number)
  const [n2, extra2 = 0] = b.split('-').map(Number)
  return n1 - n2 || extra1 - extra2
}

// A hyphen in the input is a range separator. Appended articles use 之 in the UI.
// Select records by their actual positions so appended articles are included exactly once.
function withinQuery(term, orderedKeys) {
  const text = normalize(term)
  const pieces = text.split(/[,、;]+/)
  if (pieces.length === 1 && !/[-至到~—–]/.test(text)) {
    const query = articleQuery(text, true)
    if (query.key) return { keys: new Set([query.key]), key: query.key }
    return { words: tokens(text) }
  }
  const keyOf = (v) => {
    if (!v) return ''
    const query = articleQuery(v.trim(), true)
    return !query.text && query.key
  }
  const keys = new Set()
  for (const piece of pieces) {
    const parts = piece.split(/[-至到~—–]/)
    const first = keyOf(parts[0])
    const last = keyOf(parts.at(-1))
    if (!first || !last) return { words: tokens(text) }
    const start = orderedKeys.indexOf(first)
    const end = orderedKeys.indexOf(last)
    if (parts.length > 2 || start < 0 || end < start) return { error: true, keys: new Set() }
    for (let i = start; i <= end; i++) keys.add(orderedKeys[i])
  }
  return { keys }
}

function articlePager(output, start, size, total, render) {
  if (!start && start + size >= total) return
  const nav = node('div', undefined, 'pager')
  if (start) nav.append(button('前一组', () => render(Math.max(0, start - size)), 'subtle'))
  if (start + size < total) nav.append(button('后一组', () => render(start + size), 'subtle'))
  output.append(nav)
}

function comparisonSide(row, articles) {
  const bodies = new Map()
  const unique = new Map()
  articles.forEach(([, content], i) => {
    const key = recordKey(row, i)
    bodies.set(key, content)
    unique.set(content, unique.has(content) ? null : key)
  })
  return { row, bodies, unique }
}

function compareArticles(sides, ui, changesOnly, start, render) {
  const { field, output, info } = ui
  const keys = [...new Set(sides.flatMap((s) => [...s.bodies.keys()]))].sort(orderKeys)
  const term = field.value.trim()
  const query = withinQuery(term, keys)
  const results = keys.filter((key) => {
    const [a,b] = sides.map((s) => s.bodies.get(key))
    if (changesOnly && a === b) return false
    if (query.keys) return query.keys.has(key)
    return !term || query.words.some(word => normalize([labelFor(key), a, b].join('\n')).includes(word))
  })
  const size = 14
  info.textContent = (changesOnly ? '差异 ' : '匹配 ') + fmt(results.length) + ' 项，共 ' + fmt(keys.length) + ' 个条号'
  output.replaceChildren()
  if (!results.length) {
    const message = query.error ? invalidRange
      : changesOnly ? '没有符合条件的差异。取消“只看差异”可同时查看相同条文。' : '这两个版本没有匹配项。'
    output.append(node('p', message, 'note'))
    return
  }
  output.append(node('p', '按条号并列收录文本。条号相同不代表内容对应，缺少条号也不能据此判断条文已删除。', 'explain'))
  for (const key of results.slice(start, start + size)) {
    const entry = node('section', undefined, 'paired')
    const columns = node('div', undefined, 'columns')
    const [before, after] = sides.map(s => s.bodies.get(key))
    const status = before == null ? '仅较晚版收录' : after == null ? '仅较早版收录'
      : before === after ? '正文相同' : '正文不同'
    const heading = node('h3', labelFor(key))
    heading.append(node('span', status, before === after ? 'type' : 'fix'))
    entry.append(heading, columns)
    sides.forEach(({ row, bodies, unique }, i) => {
      const cell = node('div', undefined, 'cell')
      const content = bodies.get(key)
      const text = node('p', undefined, content ? 'prose' : 'explain')
      if (content) text.append(highlighted(content, query.keys ? '' : term))
      else text.textContent = '本版未收录该条号'
      cell.append(link(row.when + ' 公布', row.url), text)
      const other = unique.get(content) === key && sides[1-i].unique.get(content)
      if (other && other !== key) {
        const title = '相同正文见' + (i ? '较早' : '较晚') + '版' + labelFor(other)
        cell.append(button(title, () => {
          field.value = labelFor(other)
          render(0)
        }, 'subtle'))
      }
      columns.append(cell)
    })
    output.append(entry)
  }
  articlePager(output, start, size, results.length, render)
}

const invalidRange = '请核对起止条号和顺序。输入“577-580、585”可查多条，附加条号请写成“第一百三十三条之一”。'

// Each reader owns its comparator. Switching results invalidates outstanding decompression.
function comparisonControl(row, articles, ui, render) {
  const alternatives = editions.get(counterpart(row)).filter(r => r !== row && r.count)
  if (!alternatives.length) return null
  const section = node('div', undefined, 'comparison')
  const selector = node('select')
  selector.setAttribute('aria-label', '对照版本')
  selector.add(new Option('选择版本对照', ''))
  for (const item of alternatives) selector.add(new Option(item.when + ' · ' + item.status, item.id))
  const label = node('label', undefined, 'tick')
  const only = node('input')
  only.type = 'checkbox'
  only.checked = true
  label.hidden = true
  label.append(only, '只看差异')
  const finish = button('结束对照', () => { selector.value = ''; change() }, 'subtle')
  finish.hidden = true
  section.append(selector, label, finish)
  ui.form.before(section)
  const view = { sides: null, only, busy: false }
  let latest = 0
  async function change() {
    const task = ++latest
    const id = selector.value
    label.hidden = true
    view.sides = null
    view.busy = Boolean(id)
    finish.hidden = !id
    if (!id) return render()
    ui.info.textContent = '正在读取对照版本…'
    ui.output.replaceChildren()
    const other = data.rows[Number(id)]
    try {
      const record = await body(other)
      if (task !== latest || !section.isConnected) return
      view.sides = [comparisonSide(row, articles), comparisonSide(other, record.articles)]
        .sort((a, b) => a.row.when.localeCompare(b.row.when))
      label.hidden = false
      view.busy = false
      render()
    } catch {
      if (task !== latest || !section.isConnected) return
      ui.info.textContent = '对照版本读取失败，请重试或结束对照。'
      ui.output.replaceChildren(button('重试对照', change))
    }
  }
  selector.onchange = change
  only.onchange = () => render()
  return view
}
