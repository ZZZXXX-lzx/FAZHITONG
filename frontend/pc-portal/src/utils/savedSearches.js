import { readSearchState, searchQuery } from './searchQuery.js'

export const MAX_SAVED_SEARCHES = 20

export function savedSearchKey(userId, kind) {
  if (!['number', 'string'].includes(typeof userId)) return null
  const id = typeof userId === 'number' && !Number.isSafeInteger(userId) ? '' : String(userId ?? '')
  if (!/^[1-9]\d*$/.test(id) || !['cases', 'regulations'].includes(kind)) return null
  return `fzt:saved-searches:v1:${id}:${kind}`
}

function normalizeFilters(filters, fields) {
  if (!filters || typeof filters !== 'object' || Array.isArray(filters)) return {}
  return readSearchState(filters, fields).filters
}

function fingerprint(filters, fields) {
  return JSON.stringify(searchQuery(filters, 1, fields))
}

export function readSavedSearches(storage, userId, kind, fields) {
  const key = savedSearchKey(userId, kind)
  if (!key) return []
  const raw = storage.getItem(key)
  let parsed
  try { parsed = JSON.parse(raw || '[]') } catch { return [] }
  if (!Array.isArray(parsed)) return []
  const ids = new Set(), queries = new Set(), items = []
  for (const item of parsed) {
    if (!item || typeof item.id !== 'string' || !item.id || item.id.length > 100
      || typeof item.name !== 'string' || !item.name.trim() || item.name.trim().length > 40) continue
    const filters = normalizeFilters(item.filters, fields)
    const query = fingerprint(filters, fields)
    if (!Object.keys(filters).length || ids.has(item.id) || queries.has(query)) continue
    items.push({ id: item.id, name: item.name.trim(), filters })
    ids.add(item.id)
    queries.add(query)
    if (items.length === MAX_SAVED_SEARCHES) break
  }
  return items
}

export function saveSearch(storage, userId, kind, fields, name, filters) {
  const key = savedSearchKey(userId, kind)
  if (!key) throw new Error('请先登录后再保存检索')
  const label = typeof name === 'string' ? name.trim() : ''
  if (!label || label.length > 40) throw new Error('名称请填写 1～40 个字符')
  const normalized = normalizeFilters(filters, fields)
  if (!Object.keys(normalized).length) throw new Error('请先提交至少一项筛选条件')
  const items = readSavedSearches(storage, userId, kind, fields)
  const existing = items.find(item => fingerprint(item.filters, fields) === fingerprint(normalized, fields))
  if (existing) return { items, duplicate: true }
  if (items.length >= MAX_SAVED_SEARCHES) throw new Error('最多保存 20 条，请先删除不再使用的检索')
  const id = globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`
  items.unshift({ id, name: label, filters: normalized })
  storage.setItem(key, JSON.stringify(items))
  return { items, duplicate: false }
}

export function removeSavedSearch(storage, userId, kind, fields, id) {
  const key = savedSearchKey(userId, kind)
  if (!key) throw new Error('请先登录')
  const items = readSavedSearches(storage, userId, kind, fields)
  const next = items.filter(item => item.id !== id)
  if (next.length !== items.length) storage.setItem(key, JSON.stringify(next))
  return next
}
