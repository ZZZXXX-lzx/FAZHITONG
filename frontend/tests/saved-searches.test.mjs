import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import vm from 'node:vm'
import * as saved from '../pc-portal/src/utils/savedSearches.js'
import * as query from '../pc-portal/src/utils/searchQuery.js'

const fields = { keyword: null, courtName: null, courtLevel: ['HIGH', 'BASE'] }
function storage() {
  const data = new Map()
  return { data, getItem: key => data.get(key) ?? null, setItem: (key, value) => data.set(key, value) }
}

test('saved searches persist supported conditions without page numbers or unrelated data', () => {
  const local = storage()
  saved.saveSearch(local, 1, 'cases', fields, ' 劳动检索 ', { keyword: ' 劳动 ', page: '3', token: 'secret' })
  const items = saved.readSavedSearches(local, 1, 'cases', fields)
  assert.equal(items[0].name, '劳动检索')
  assert.deepEqual(items[0].filters, { keyword: '劳动' })
  assert.equal([...local.data.values()][0].includes('secret'), false)
})

test('accounts and case/regulation collections remain separate during reads and deletes', () => {
  const local = storage()
  const a = saved.saveSearch(local, 1, 'cases', fields, 'A', { keyword: '合同' }).items[0]
  saved.saveSearch(local, 2, 'cases', fields, 'B', { keyword: '交通' })
  saved.saveSearch(local, 1, 'regulations', fields, '法规', { keyword: '民法典' })
  assert.equal(saved.readSavedSearches(local, 2, 'cases', fields)[0].name, 'B')
  saved.removeSavedSearch(local, 2, 'cases', fields, a.id)
  assert.equal(saved.readSavedSearches(local, 1, 'cases', fields)[0].id, a.id)
  assert.equal(saved.readSavedSearches(local, 2, 'cases', fields).length, 1)
  saved.removeSavedSearch(local, 1, 'cases', fields, a.id)
  assert.equal(saved.readSavedSearches(local, 1, 'cases', fields).length, 0)
  assert.equal(saved.readSavedSearches(local, 1, 'regulations', fields).length, 1)
})

test('equivalent conditions are deduplicated regardless of name and property order', () => {
  const local = storage()
  saved.saveSearch(local, 1, 'cases', fields, 'first', { keyword: '合同', courtName: '北京' })
  const result = saved.saveSearch(local, 1, 'cases', fields, 'second', { courtName: '北京', keyword: '合同', page: '9' })
  assert.equal(result.duplicate, true)
  assert.equal(result.items.length, 1)
  assert.equal(result.items[0].name, 'first')
})

test('invalid accounts, names, and empty or unsupported conditions cannot be saved', () => {
  const local = storage()
  for (const id of [null, '', 'guest', 0, -1, Number.MAX_SAFE_INTEGER + 1, { toString: null }]) {
    assert.equal(saved.savedSearchKey(id, 'cases'), null)
    assert.throws(() => saved.saveSearch(local, id, 'cases', fields, 'test', { keyword: '合同' }))
  }
  assert.throws(() => saved.saveSearch(local, 1, 'other', fields, 'test', { keyword: '合同' }))
  for (const name of ['', ' ', 'x'.repeat(41)]) {
    assert.throws(() => saved.saveSearch(local, 1, 'cases', fields, name, { keyword: '合同' }))
  }
  for (const filters of [{}, { keyword: [] }, { courtLevel: 'UNKNOWN' }]) {
    assert.throws(() => saved.saveSearch(local, 1, 'cases', fields, 'test', filters))
  }
  assert.equal(local.data.size, 0)
})

test('malformed cached data is ignored and valid entries are sanitized', () => {
  const local = storage(), key = saved.savedSearchKey(1, 'cases')
  for (const raw of ['broken', 'null', '{}']) {
    local.setItem(key, raw)
    assert.deepEqual(saved.readSavedSearches(local, 1, 'cases', fields), [])
  }
  local.setItem(key, JSON.stringify([
    null, { id: 'bad', name: 'bad', filters: {} },
    { id: 'ok', name: 'test', filters: { keyword: '合同', ignored: 'secret' } },
    { id: 'duplicate', name: 'test2', filters: { keyword: '合同' } },
  ]))
  assert.deepEqual(saved.readSavedSearches(local, 1, 'cases', fields), [{ id: 'ok', name: 'test', filters: { keyword: '合同' } }])
})

test('capacity errors preserve saved entries and deleting frees a slot', () => {
  const local = storage()
  for (let i = 0; i < 20; i++) saved.saveSearch(local, 1, 'cases', fields, `name${i}`, { keyword: `word${i}` })
  assert.throws(() => saved.saveSearch(local, 1, 'cases', fields, 'extra', { keyword: 'extra' }))
  const items = saved.readSavedSearches(local, 1, 'cases', fields)
  assert.equal(items.length, 20)
  saved.removeSavedSearch(local, 1, 'cases', fields, items[0].id)
  assert.equal(saved.saveSearch(local, 1, 'cases', fields, 'extra', { keyword: 'extra' }).items.length, 20)
})

test('storage write failure is propagated without a false saved result', () => {
  const local = storage()
  const before = saved.saveSearch(local, 1, 'cases', fields, 'original', { keyword: '合同' }).items
  local.setItem = () => { throw new Error('quota') }
  assert.throws(() => saved.saveSearch(local, 1, 'cases', fields, 'new', { keyword: '交通' }))
  assert.deepEqual(saved.readSavedSearches(local, 1, 'cases', fields), before)
})

async function component(prompt = async () => ({ value: '常用条件' }), local = storage()) {
  const file = await readFile(new URL('../pc-portal/src/components/SavedSearches.vue', import.meta.url), 'utf8')
  const source = file.match(/<script setup>([\s\S]*?)<\/script>/)[1]
  const props = { kind: 'cases', fields, filters: { keyword: '合同' } }
  const user = { isLoggedIn: true, userInfo: { userId: 1 } }
  const emitted = [], messages = [], watches = []
  const context = vm.createContext({
    localStorage: local,
    defineProps: () => props,
    defineEmits: () => (...args) => emitted.push(args),
  })
  const mocks = {
    './AccountSearches.vue': { default: {} },
    vue: {
      ref: value => ({ value }), computed: get => ({ get value() { return get() } }),
      watch: (get, callback, options) => { watches.push(callback); if (options.immediate) callback() },
      onMounted: () => {}, onBeforeUnmount: () => {},
    },
    'element-plus': { ElMessageBox: { prompt }, ElMessage: {
      success: message => messages.push(message), info: message => messages.push(message), error: message => messages.push(message),
    } },
    '@/store/user': { useUserStore: () => user },
    '@/utils/searchQuery': query,
    '@/utils/savedSearches': saved,
  }
  const module = new vm.SourceTextModule(`${source}\nexport { saveCurrent, apply, remove, items, reload, account, storageError }`, { context })
  await module.link(name => {
    const exports = mocks[name]
    return new vm.SyntheticModule(Object.keys(exports), function () {
      for (const [key, value] of Object.entries(exports)) this.setExport(key, value)
    }, { context })
  })
  await module.evaluate()
  return { ...module.namespace, props, user, emitted, messages, watches, local }
}

test('save uses submitted snapshot and reuse emits only the stored conditions', async () => {
  let resolve
  const pending = new Promise(done => { resolve = done })
  const c = await component(() => pending)
  const saving = c.saveCurrent()
  c.props.filters = { keyword: '后来提交的条件' }
  resolve({ value: '合同检索' })
  await saving
  assert.equal(c.items.value[0].filters.keyword, '合同')
  c.apply(c.items.value[0])
  assert.equal(c.emitted[0][0], 'apply')
  assert.equal(c.emitted[0][1].keyword, '合同')
  c.remove(c.items.value[0])
  assert.equal(c.items.value.length, 0)
})

test('switching accounts while the naming dialog is open cannot save to either account', async () => {
  let resolve
  const pending = new Promise(done => { resolve = done })
  const c = await component(() => pending)
  const saving = c.saveCurrent()
  c.user.userInfo = { userId: 2 }
  c.watches[0]()
  resolve({ value: '旧账号条件' })
  await saving
  assert.equal(c.items.value.length, 0)
  assert.equal(c.local.data.size, 0)
  assert.equal(c.messages.length, 0)
})

test('logging out clears displayed items and stale clicks cannot apply another account data', async () => {
  const c = await component()
  await c.saveCurrent()
  const old = c.items.value[0]
  c.user.isLoggedIn = false
  c.watches[0]()
  assert.equal(c.items.value.length, 0)
  c.apply(old)
  assert.equal(c.emitted.length, 0)
  c.user.isLoggedIn = true
  c.user.userInfo = { userId: 2 }
  c.watches[0]()
  c.apply(old)
  assert.equal(c.emitted.length, 0)
  c.user.userInfo = { userId: 1 }
  c.watches[0]()
  assert.equal(c.items.value[0].id, old.id)
})

test('cancelled naming and blocked browser storage do not report success', async () => {
  const cancelled = await component(async () => { throw 'cancel' })
  await cancelled.saveCurrent()
  assert.equal(cancelled.local.data.size, 0)
  assert.equal(cancelled.messages.length, 0)
  const blocked = await component(undefined, { getItem: () => { throw new Error('blocked') } })
  assert.ok(blocked.storageError.value)
  await blocked.saveCurrent()
  assert.equal(blocked.messages.some(message => message.includes('已保存')), false)
})
