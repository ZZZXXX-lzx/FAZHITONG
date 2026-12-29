// Keep only supported scalar filters; route arrays and unrelated keys are ignored.
export function readSearchState(query, fields) {
  const filters = {}
  for (const [field, choices] of Object.entries(fields)) {
    const value = typeof query[field] === 'string' ? query[field].trim() : ''
    if (value && (!choices || choices.includes(value))) filters[field] = value
  }
  const value = typeof query.page === 'string' && /^[1-9]\d*$/.test(query.page) ? Number(query.page) : 1
  const page = Number.isSafeInteger(value) && value <= 2147483647 ? value : 1
  return { filters, page }
}

export function searchQuery(filters, page, fields) {
  const query = {}
  for (const field of Object.keys(fields)) {
    if (filters[field]) query[field] = String(filters[field])
  }
  if (page > 1) query.page = String(page)
  return query
}

const knowledgeFields = { keyword: null, categoryId: null, sort: ['hot'] }

export function knowledgeSearchState(query) {
  const { filters, page } = readSearchState(query, knowledgeFields)
  if (!/^[1-9]\d*$/.test(filters.categoryId) || !Number.isSafeInteger(Number(filters.categoryId))) {
    delete filters.categoryId
  }
  return { filters, page, query: searchQuery(filters, page, knowledgeFields) }
}

export function caseSearchReturnPath(value) {
  return typeof value === 'string' && /^\/cases(?:\?|$)/.test(value) ? value : ''
}

export function regulationReturnPath(value) {
  return typeof value === 'string' && /^\/regulations\?/.test(value) ? value : ''
}
