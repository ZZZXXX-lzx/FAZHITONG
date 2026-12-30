'use strict'

// Keep draft criteria separate so cancelling a dialog or an in-flight scan is reversible.
let criteria = {}
let issuers = []
function useCriteria(values = {}) {
  criteria = { ...values }
  const active = Object.values(criteria).some(Boolean)
  $('advanced').textContent = active ? '已筛选' : '更多筛选'
  $('advanced').classList.toggle('active', active)
  const applied = [criteria.issuer || criteria.issuerWord, criteria.subject,
    criteria.titleOnly && '只查法规标题',
    criteria.edition && $('edition').querySelector('option[value="' + criteria.edition + '"]').textContent]
  const summary = applied.filter(Boolean).join(' · ')
  $('advanced').title = summary || '更多筛选'
  $('examples').hidden = active
  $('applied').hidden = !active
  $('choices').textContent = summary
}

function updateIssuers(value = '') {
  const word = normalize($('issuerKeyword').value)
  const options = issuers.filter(([name]) => !word || normalize(name).includes(word))
  const label = word ? '含关键词的全部机关（' + options.length + '）' : '全部发布机关'
  $('issuer').replaceChildren(new Option(label, ''),
    ...options.map(([name, count]) => new Option(name + '（' + count + '）', name)))
  $('issuer').value = value
}

function fillCriteria(values) {
  $('issuerKeyword').value = values.issuerWord || ''
  updateIssuers(values.issuer)
  $('edition').value = values.edition || ''
  $('titleOnly').checked = Boolean(values.titleOnly)
  $('subject').value = values.subject || ''
}

function attachCriteria() {
  const counts = new Map()
  for (const row of groups.laws) {
    if (row.note) counts.set(row.note, (counts.get(row.note) || 0) + 1)
  }
  const collator = new Intl.Collator('zh-CN')
  issuers = [...counts].sort(([a], [b]) => collator.compare(a, b))
  const subjects = new Map()
  for (const row of groups.cases) {
    if (row.subject) subjects.set(row.subject, (subjects.get(row.subject) || 0) + 1)
  }
  for (const [name, count] of [...subjects].sort((a,b) => b[1] - a[1])) {
    $('subject').add(new Option(name + '（' + count + '）', name))
  }
  $('removeCriteria').onclick = () => { useCriteria(); search() }
  $('advanced').onclick = () => {
    $('lawCriteria').hidden = group !== 'laws'
    $('caseCriteria').hidden = group !== 'cases'
    fillCriteria(criteria)
    $('criteria').showModal()
  }
  $('issuerKeyword').oninput = () => updateIssuers()
  $('cancelCriteria').onclick = () => $('criteria').close()
  $('resetCriteria').onclick = () => fillCriteria({})
  $('filterForm').onsubmit = (e) => {
    e.preventDefault()
    if (group === 'laws') {
      useCriteria({ issuer: $('issuer').value, issuerWord: normalize($('issuerKeyword').value),
        edition: $('edition').value, titleOnly: $('titleOnly').checked })
      if (criteria.titleOnly) $('full').checked = false
    } else {
      useCriteria({ subject: $('subject').value })
      if (criteria.subject && $('kind').value !== '最高法指导性案例') $('kind').value = ''
    }
    $('criteria').close()
    search()
  }
}

// Keep the statute and the court interpretation in separate article number spaces.
function procedureNames(text) {
  const match = text.match(/^(?:最高人民法院关于适用)?(?:中华人民共和国)?(刑事诉讼法|民事诉讼法|行政诉讼法|[刑民行]诉法)(的解释|司法解释|解释)?$/)
  if (!match) return null
  const law = '中华人民共和国' + ({ 刑: '刑事', 民: '民事', 行: '行政' })[match[1][0]] + '诉讼法'
  const interpretation = '最高人民法院关于适用《' + law + '》的解释'
  return { law, interpretation, explicit: !!match[2], short: match[1].length === 3 }
}

function directoryQuery(term) {
  if (group === 'links' || group === 'reviews') return { text: normalize(term) }
  const text = normalize(term)
  if (group === 'cases' && /^\d{1,3}$/.test(text)) return { text: '指导案例' + Number(text) + '号' }
  const issuer = group === 'laws' && text.match(/^机关:\s*(\S+)(?:\s+|$)/)
  const query = articleQuery(issuer ? text.slice(issuer[0].length) : text)
  if (group !== 'laws') return query
  if (issuer) query.issuer = issuer[1]
  const names = procedureNames(query.text)
  if (names && (query.key || names.short || names.explicit)) {
    query.exactLaw = names.explicit ? names.interpretation : names.law
    if (query.key && !names.explicit && !issuer) {
      query.relatedTitle = names.interpretation
      const [article, extra] = query.key.split('-')
      const abbreviation = shortName(names.law)[0] + '诉法解释'
      query.related = abbreviation + '第' + article + '条' + (extra ? '之' + extra : '')
    }
    query.text = query.exactLaw
  }
  return query
}

function matchesCriteria(row, query, words, choice) {
  if (row.group !== 'laws') return !choice.subject || choice.subject === row.subject
  if (query.exactLaw && normalize(row.name) !== query.exactLaw) return false
  if (choice.issuer && row.note !== choice.issuer) return false
  if (!choice.issuer && choice.issuerWord && !normalize(row.note).includes(choice.issuerWord)) return false
  if (query.issuer && !normalize(row.note).includes(query.issuer)) return false
  const history = ['历史版本','效力已变更'].includes(row.status)
  if ((choice.edition === 'recent' && history) || (choice.edition === 'history' && !history)) return false
  if (choice.edition === 'future' && (!row.effective || row.effective <= data.snapshot || row.kind === '国际条约')) return false
  return !choice.titleOnly || hasText(normalize(row.name), words)
}
