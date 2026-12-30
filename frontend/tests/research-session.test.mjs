import test from 'node:test'
import assert from 'node:assert/strict'
import { listSessions, matchesSample, ownerOf, publicRow, readSession, saveSession } from '../pc-portal/src/utils/researchSession.js'

function memory() {
  const map = new Map()
  return {
    get length() { return map.size },
    key: i => [...map.keys()][i],
    setItem: (k,v) => map.set(k,v),
    getItem: k => map.get(k),
    removeItem: k => map.delete(k),
  }
}
const seed = { id: 1, causeName: '示例', fullText: '不保存全文', token: '不保存账号' }
const meta = { id: 1, name: '测试', loaded: 1, total: 1, account: 'guest', scope: '示例' }
const state = {
  base: publicRow(seed), first: '2', last: '2', pages: 1, term: '付款', year: '', citation: '',
  chosen: ['', ''], filter: '', limit: 8, selected: ['2'], ranked: [{r: {id: 2}, shared: [], hits: []}],
}
test('保存字段白名单及账号隔离', async () => {
  const store = memory()
  await saveSession(store, meta, state, () => true)
  const saved = await readSession(store, 1, 'guest')
  assert.deepEqual(saved.base, { id: 1, causeName: '示例' })
  assert.equal(saved.term, '付款')
  const owner = ownerOf({ token: 'x', userInfo: { userId: 8 } })
  await assert.rejects(readSession(store, 1, owner))
  assert.deepEqual(listSessions(store, owner), [])
  assert.equal(store.length, 0)
})
test('存储空间不足和保存中途切换不会覆盖旧进度', async () => {
  const store = memory()
  await saveSession(store, meta, state, () => true)
  const next = { ...state, term: '新争议词' }
  assert.equal(await saveSession(store, meta, next, () => false), false)
  store.setItem = () => { throw Error('quota') }
  await assert.rejects(saveSession(store, meta, next, () => true))
  assert.equal((await readSession(store, 1, 'guest')).term, '付款')
})
test('首尾编号、总数、基准信息或撤下状态变化时拒绝续读', () => {
  const page = { list: [{id: 2}], total: 1 }
  const s = { ...state, total: 1 }
  assert.ok(matchesSample(s, seed, page, page))
  for (const changed of [{...page, total: 2}, {...page, list: [{id: 3}]}, {...page, list: [{id: 2, retired: true}]}]) {
    assert.equal(matchesSample(s, seed, changed, page), false)
    assert.equal(matchesSample(s, seed, page, changed), false)
  }
  assert.equal(matchesSample(s, {...seed, causeName:'其他'}, page, page), false)
})
