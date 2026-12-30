// Store only selected fields used in analysis and reports. Never persist the report draft.
const prefix = 'fzt.research.v1.'
const idPattern = /^[1-9]\d{0,14}$/
const fields = ['id', 'abstractText', 'focusPoints', 'causeName', 'judgmentBasis', 'judgmentResult',
  'courtName', 'caseYear', 'caseNo', 'source', 'retired']
export const publicRow = row => Object.fromEntries(fields.map(k => [k, row[k]]))
export const pageIds = rows => rows.map(row => String(row.id)).join(',')
export const ownerOf = user => user.token ? (user.userInfo?.userId ? 'account-' + user.userInfo.userId : '') : 'guest'

export function keys(storage) {
  return Array.from({ length: storage.length }, (_, i) => storage.key(i))
    .filter(key => key?.startsWith(prefix))
}

export function clearSessions() {
  try {
    for (const key of keys(sessionStorage)) sessionStorage.removeItem(key)
  } catch { /* Session storage may be blocked. */ }
}

export function listSessions(storage, owner) {
  const list = []
  for (const key of keys(storage)) {
    try {
      const { id, name, saved, loaded, total, scope, account } = JSON.parse(storage.getItem(key))
      if (!owner || account !== owner || !idPattern.test(id) || key !== prefix + id ||
          typeof name !== 'string' || typeof scope !== 'string' || !Number.isFinite(saved) ||
          !Number.isInteger(loaded) || !Number.isInteger(total)) throw Error()
      list.push({ id, name, saved, loaded, total, scope })
    } catch { storage.removeItem(key) }
  }
  return list.sort((a, b) => b.saved - a.saved)
}

export function removeSession(storage, id) {
  storage.removeItem(prefix + id)
}

async function pack(text) {
  if (typeof CompressionStream !== 'function' || typeof DecompressionStream !== 'function') return text
  const stream = new Blob([text]).stream().pipeThrough(new CompressionStream('gzip'))
  const bytes = new Uint8Array(await new Response(stream).arrayBuffer())
  let binary = ''
  for (let i = 0; i < bytes.length; i += 8192) binary += String.fromCharCode(...bytes.subarray(i, i + 8192))
  return 'gz:' + btoa(binary)
}

async function unpack(payload) {
  if (!payload.startsWith('gz:')) return payload
  const bytes = Uint8Array.from(atob(payload.slice(3)), c => c.charCodeAt(0))
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))
  return new Response(stream).text()
}

export async function saveSession(storage, meta, state, current) {
  if (!meta.account || !idPattern.test(meta.id)) throw Error()
  const payload = await pack(JSON.stringify(state))
  if (!current()) return false
  // A single setItem keeps the previous save intact when the browser quota is exhausted.
  storage.setItem(prefix + meta.id, JSON.stringify({ ...meta, saved: Date.now(), payload }))
  return true
}

export async function readSession(storage, id, owner) {
  const meta = JSON.parse(storage.getItem(prefix + id))
  if (!owner || owner !== meta?.account || String(meta.id) !== String(id)) throw Error()
  const state = JSON.parse(await unpack(meta.payload))
  const { ranked, pages, chosen, selected, term, citation, filter, year, limit, first, last } = state
  if (!Number.isSafeInteger(pages) || pages < 1 || Math.ceil(meta.loaded / 60) !== pages ||
      !Number.isSafeInteger(meta.total) || meta.total < meta.loaded || !Number.isSafeInteger(meta.loaded) ||
      !Number.isSafeInteger(limit) || limit < 1 || !Array.isArray(chosen) || chosen.length !== 2 ||
      ![term, citation, filter, year, first, last, ...chosen].every(x => typeof x === 'string') ||
      !Array.isArray(selected) || !Array.isArray(ranked) || ranked.length > meta.loaded ||
      ranked.some(x => !idPattern.test(x?.r?.id) || x.r.retired || !Array.isArray(x.hits) || !Array.isArray(x.shared)))
    throw Error()
  return { ...state, total: meta.total, loaded: meta.loaded, saved: meta.saved }
}

export function matchesSample(state, seed, head, tail) {
  return JSON.stringify(publicRow(seed)) === JSON.stringify(state.base) &&
    [head, tail].every(page => page.total === state.total) &&
    pageIds(head.list) === state.first && pageIds(tail.list) === state.last &&
    ![...head.list, ...tail.list].some(r => r.retired && state.ranked.some(x => String(x.r.id) === String(r.id)))
}
