import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import vm from 'node:vm'
import * as searchQuery from '../pc-portal/src/utils/searchQuery.js'

function deferred() {
  let resolve, reject
  const promise = new Promise((yes, no) => { resolve = yes; reject = no })
  return { promise, resolve, reject }
}

async function workspace(overrides = {}, manage = false, query = {}, confirm = async () => {}) {
  const file = manage === 'clients' ? 'clients/ClientManage.vue' : manage ? 'cases/CaseManage.vue' : 'home/LawyerHome.vue'
  const source = (await readFile(new URL(`../pc-portal/src/views/lawyer/${file}`, import.meta.url), 'utf8')).match(/<script setup>([\s\S]*?)<\/script>/)[1]
  const user = { token: 'a', isLoggedIn: true, userInfo: { userId: 7 } }
  const route = { query }
  const calls = [], messages = [], watches = [], navigations = []
  const defaults = {
    caseStats: async () => ({ total: 30, inProgress: 20, closed: 8 }),
    clientList: async () => ({ list: [{ id: 1 }], total: 150 }),
    caseList: async () => ({ list: [{ id: 1, caseName: '合同案件' }], total: 30 }),
    pending: async () => ({ list: [], total: 0 }),
    lawyer: async () => ({ list: [], total: 0 }),
    getById: async id => ({ id }),
    answer: async () => ({}),
    caseCreate: async () => ({}), caseUpdate: async () => ({}), caseTransition: async () => ({}),
    clientCreate: async () => ({}), clientUpdate: async () => ({}), clientDelete: async () => ({}),
  }
  const api = Object.fromEntries(Object.entries({ ...defaults, ...overrides }).map(([name, fn]) => [name, (...args) => {
    calls.push({ name, args })
    return fn(...args)
  }]))
  const context = vm.createContext({})
  const mocks = {
    '../../../../../shared/ResponsiveTable.vue': { default: {} },
    '@/views/agenda/AgendaWeek.vue': { default: {} },
    './LawyerTasks.vue': { default: {} },
    './RecentDocuments.vue': { default: {} },
    vue: {
      ref: value => ({ value }), reactive: value => value,
      computed: get => ({ get value() { return get() } }),
      watch: (get, callback) => watches.push(callback), onMounted: () => {}, onBeforeUnmount: () => {},
    },
    'vue-router': { useRoute: () => route, useRouter: () => ({ replace: async value => { route.query = value.query }, push: value => navigations.push(value) }) },
    '@/utils/searchQuery': searchQuery,
    '@/store/user': { useUserStore: () => user },
    '@/api': { consultationApi: api, userApi: { lawyer: api.profile } },
    'element-plus': { ElMessageBox: { confirm }, ElMessage: Object.fromEntries(['success', 'warning', 'error'].map(kind => [kind, text => messages.push({ kind, text })])) },
  }
  const names = manage === 'clients' ? `load, search, changePage, searchCases, linkedCases, keyword, page, total, clients,
    loadError, loading, openCreate, openEdit, form, save, saving, showDialog, remove, deletingIds` : manage ? `load, loadClients, loadStats, clientTotal, stats, filterStatus, keyword, cases,
    search, changePage, page, total, loadError, loading, openCreate, openEdit, form, save, saving,
    showDialog, transition, busyIds, options, findClients, useClient, clearClient, filterClient, clientError, resolveClient, filterByClient, clearCase` : `loadOverview, loadConsultations, refresh, statCards,
    caseStats, recentCases, clientTotal, overviewError, recentError, consultTab, consultPage, consultList,
    consultError, consultLoading, watchTab, changeConsultPage, handleAnswer, answerContent, submitAnswer,
    answerSubmitting, answerDialog, handleView, detailItem, detailDialog`
  const module = new vm.SourceTextModule(`${source}\nexport { ${names} }`, { context })
  await module.link(name => {
    const exports = mocks[name]
    return new vm.SyntheticModule(Object.keys(exports), function () {
      for (const [key, value] of Object.entries(exports)) this.setExport(key, value)
    }, { context })
  })
  await module.evaluate()
  return { ...module.namespace, user, route, calls, messages, watches, navigations }
}

test('workspace uses current lawyer and real totals rather than fetched list lengths', async () => {
  const p = await workspace()
  await p.loadOverview()
  assert.equal(p.statCards.value[0].value, 30)
  assert.equal(p.statCards.value[3].value, 150)
  assert.equal(p.statCards.value[1].to.query.status, 'IN_PROGRESS')
  assert.equal(p.recentCases.value[0].caseName, '合同案件')
  assert.equal(p.calls.find(call => call.name === 'caseStats').args[0], 7)
  assert.equal(p.calls.find(call => call.name === 'clientList').args[0].size, 1)
  assert.equal(p.calls.find(call => call.name === 'caseList').args[0].size, 5)
})

test('partial failures remain unknown while successful zero counts stay zero', async () => {
  const p = await workspace({
    caseStats: async () => ({ total: 0, inProgress: 0, closed: 0 }),
    clientList: async () => { throw new Error('offline') },
    caseList: async () => { throw new Error('offline') },
  })
  await p.loadOverview()
  assert.equal(p.statCards.value[0].value, 0)
  assert.equal(p.statCards.value[3].value, null)
  assert.ok(p.overviewError.value)
  assert.ok(p.recentError.value)
})

test('my consultations use the current-lawyer endpoint with explicit pagination', async () => {
  const p = await workspace({ lawyer: async () => ({ list: [{ id: 9 }], total: 25 }) })
  p.consultTab.value = 'mine'
  await p.watchTab()
  await p.changeConsultPage(2)
  const calls = p.calls.filter(call => call.name === 'lawyer')
  assert.equal(calls[0].args[0], 7)
  assert.equal(calls[0].args[1].size, 10)
  assert.equal(calls[1].args[1].page, 2)
  assert.equal(p.calls.some(call => call.name === 'all'), false)
})

test('missing identity never defaults to lawyer one or requests unscoped data', async () => {
  const p = await workspace()
  p.user.userInfo = {}
  await p.refresh()
  assert.equal(p.calls.length, 0)
  assert.ok(p.overviewError.value)
  assert.ok(p.consultError.value)
})

test('old overview responses cannot overwrite the next account workspace', async () => {
  const old = deferred()
  const p = await workspace({ caseStats: id => id === 7 ? old.promise : Promise.resolve({ total: 2 }) })
  const loading = p.loadOverview()
  p.user.userInfo = { userId: 8 }
  p.user.token = 'b'
  await p.watches[0]()
  old.resolve({ total: 1000 })
  await loading
  assert.equal(p.statCards.value[0].value, 2)
})

test('a slow public queue response cannot replace the selected personal list', async () => {
  const pending = deferred()
  const p = await workspace({ pending: () => pending.promise, lawyer: async () => ({ list: [{ id: 9 }], total: 1 }) })
  const first = p.loadConsultations()
  p.consultTab.value = 'mine'
  await p.watchTab()
  pending.resolve({ list: [{ id: 1 }], total: 1 })
  await first
  assert.equal(p.consultList.value[0].id, 9)
  assert.equal(p.consultLoading.value, false)
})

test('reply rejects blanks, resets previous drafts and suppresses duplicate submissions', async () => {
  const pending = deferred()
  const p = await workspace({ answer: () => pending.promise })
  p.answerContent.value = 'old draft'
  p.handleAnswer({ id: 10, status: 0, consultationType: 'LAWYER' })
  assert.equal(p.answerContent.value, '')
  p.answerContent.value = ' '
  await p.submitAnswer()
  assert.equal(p.calls.filter(call => call.name === 'answer').length, 0)
  p.answerContent.value = '  回复内容  '
  const first = p.submitAnswer()
  await p.submitAnswer()
  assert.equal(p.calls.filter(call => call.name === 'answer').length, 1)
  assert.equal(p.calls.find(call => call.name === 'answer').args[2], '回复内容')
  pending.resolve({})
  await first
  assert.equal(p.answerDialog.value, false)
  assert.equal(p.answerSubmitting.value, false)
})

test('a late detail response cannot display the previous account consultation', async () => {
  const pending = deferred()
  const p = await workspace({ getById: () => pending.promise })
  const viewing = p.handleView({ id: 5 })
  p.user.userInfo = { userId: 8 }
  p.user.token = 'b'
  await p.watches[0]()
  pending.resolve({ id: 5 })
  await viewing
  assert.equal(p.detailDialog.value, false)
  assert.equal(p.detailItem.value, null)
})

test('case management honors dashboard filters and recent-case search links', async () => {
  const p = await workspace({}, true, { status: 'IN_PROGRESS', keyword: '合同案件' })
  await p.load()
  assert.equal(p.calls[0].args[0].status, 'IN_PROGRESS')
  assert.equal(p.calls[0].args[0].keyword, '合同案件')
  p.route.query = { status: 'unknown', keyword: ['not', 'scalar'] }
  await p.watches[0]()
  assert.equal(p.filterStatus.value, '')
  assert.equal(p.keyword.value, '')
})

test('case management client total remains consistent with workspace statistics', async () => {
  const p = await workspace({}, true)
  await p.loadClients()
  assert.equal(p.clientTotal.value, 150)
  assert.equal(p.calls[0].args[0].size, 1)
})

test('managed cases retain submitted filters while paging and restore linked page numbers', async () => {
  const p = await workspace({ caseList: async () => ({ list: [], total: 90 }) }, true,
    { status: 'IN_PROGRESS', keyword: '合同', page: '3' })
  await p.load(false)
  assert.equal(p.calls[0].args[0].page, 3)
  assert.equal(p.calls[0].args[0].size, 20)
  p.keyword.value = '草稿'
  await p.changePage(4)
  assert.equal(p.calls[1].args[0].keyword, '合同')
  assert.equal(p.route.query.keyword, '合同')
  assert.equal(p.route.query.page, '4')
  await p.search()
  assert.equal(p.calls[2].args[0].keyword, '草稿')
  assert.equal(p.calls[2].args[0].page, 1)
})

test('managed cases recover when a bookmarked page no longer exists', async () => {
  const p = await workspace({ caseList: async () => ({ list: [{ id: 1 }], total: 21 }) }, true, { page: '8' })
  await p.load()
  assert.equal(p.page.value, 2)
  assert.equal(p.route.query.page, '2')
  assert.equal(p.calls.filter(call => call.name === 'caseList').length, 2)
})

test('a slow old filter request cannot replace the current managed case list', async () => {
  const old = deferred()
  let calls = 0
  const p = await workspace({ caseList: () => ++calls === 1 ? old.promise : Promise.resolve({ list: [{ id: 2 }], total: 1 }) }, true)
  const first = p.load()
  p.keyword.value = '新条件'
  await p.search()
  old.resolve({ list: [{ id: 1 }], total: 100 })
  await first
  assert.equal(p.cases.value[0].id, 2)
  assert.equal(p.total.value, 1)
  assert.equal(p.loading.value, false)
})

test('switching account rejects old managed-case, statistics and client responses', async () => {
  const old = deferred()
  const p = await workspace({
    caseList: params => params.lawyerId === 7 ? old.promise : Promise.resolve({ list: [{ id: 8 }], total: 1 }),
    caseStats: id => id === 7 ? old.promise : Promise.resolve({ total: 1 }),
    clientList: params => params.lawyerId === 7 ? old.promise : Promise.resolve({ total: 2 }),
  }, true)
  const requests = Promise.all([p.load(), p.loadStats(), p.loadClients()])
  p.user.userInfo = { userId: 8 }
  p.user.token = 'b'
  await p.watches[1]()
  old.resolve({ list: [{ id: 7 }], total: 700 })
  await requests
  assert.equal(p.cases.value[0].id, 8)
  assert.equal(p.stats.value.total, 1)
  assert.equal(p.clientTotal.value, 2)
})

test('managed-case save trims names, rejects blanks and blocks repeated writes', async () => {
  const pending = deferred()
  const p = await workspace({ caseCreate: () => pending.promise }, true)
  p.openCreate()
  p.form.caseName = '   '
  await p.save()
  assert.equal(p.calls.length, 0)
  p.form.caseName = ' 合同案件 '
  const first = p.save()
  await p.save()
  assert.equal(p.calls.filter(call => call.name === 'caseCreate').length, 1)
  assert.equal(p.calls[0].args[0].caseName, '合同案件')
  pending.resolve({})
  await first
  assert.equal(p.saving.value, false)
  assert.equal(p.showDialog.value, false)
})

test('late save success cannot close the next account editor or show its success notice', async () => {
  const pending = deferred()
  const p = await workspace({ caseUpdate: () => pending.promise }, true)
  p.openEdit({ id: 1, caseName: '旧案件' })
  const saving = p.save()
  p.user.userInfo = { userId: 8 }
  p.user.token = 'b'
  await p.watches[1]()
  p.openCreate()
  p.form.caseName = '新账号案件'
  pending.resolve({})
  await saving
  assert.equal(p.showDialog.value, true)
  assert.equal(p.form.caseName, '新账号案件')
  assert.equal(p.messages.some(message => message.kind === 'success'), false)
})

test('case transitions reject invalid actions and suppress duplicate submissions per row', async () => {
  const pending = deferred()
  const p = await workspace({ caseTransition: () => pending.promise }, true)
  const row = { id: 1, status: 'IN_PROGRESS' }
  await p.transition(row, 'ARCHIVE')
  assert.equal(p.calls.length, 0)
  const first = p.transition(row, 'CLOSE')
  await p.transition(row, 'CLOSE')
  assert.equal(p.calls.filter(call => call.name === 'caseTransition').length, 1)
  assert.equal(p.busyIds.value.length, 1)
  pending.resolve({})
  await first
  assert.equal(p.busyIds.value.length, 0)
})

test('managed-case load failure is explicit and can be retried', async () => {
  let calls = 0
  const p = await workspace({ caseList: async () => {
    if (++calls === 1) throw new Error('offline')
    return { list: [{ id: 2 }], total: 1 }
  } }, true)
  await p.load()
  assert.ok(p.loadError.value)
  assert.equal(p.cases.value.length, 0)
  await p.load()
  assert.equal(p.loadError.value, '')
  assert.equal(p.cases.value[0].id, 2)
})

test('client paging restores address state and keeps unsubmitted input separate', async () => {
  const p = await workspace({}, 'clients', { keyword: '北京', page: '3' })
  await p.load(false)
  assert.equal(p.calls[0].args[0].page, 3)
  assert.equal(p.calls[0].args[0].size, 20)
  p.keyword.value = '新草稿'
  await p.changePage(4)
  assert.equal(p.calls[1].args[0].keyword, '北京')
  assert.equal(p.route.query.page, '4')
  await p.search()
  assert.equal(p.calls[2].args[0].keyword, '新草稿')
  assert.equal(p.page.value, 1)
})

test('an old client filter response cannot overwrite newer results', async () => {
  const old = deferred()
  let calls = 0
  const p = await workspace({ clientList: () => ++calls === 1 ? old.promise : Promise.resolve({ list: [{ id: 2 }], total: 1 }) }, 'clients')
  const first = p.load()
  p.keyword.value = 'new'
  await p.search()
  old.resolve({ list: [{ id: 1 }], total: 50 })
  await first
  assert.equal(p.clients.value[0].id, 2)
  assert.equal(p.total.value, 1)
})

test('old-account client responses cannot restore cleared information', async () => {
  const old = deferred()
  const p = await workspace({ clientList: params => params.lawyerId === 7 ? old.promise : Promise.resolve({ list: [{ id: 8 }], total: 1 }) }, 'clients')
  const first = p.load()
  p.user.userInfo = { userId: 8 }
  p.user.token = 'b'
  await p.watches[1]()
  old.resolve({ list: [{ id: 7 }], total: 7 })
  await first
  assert.equal(p.clients.value[0].id, 8)
  assert.equal(p.total.value, 1)
})

test('missing lawyer identity prevents all client reads and writes', async () => {
  const p = await workspace({}, 'clients')
  p.user.userInfo = {}
  await p.load()
  p.form.clientName = '客户'
  await p.save()
  await p.remove({ id: 1 })
  assert.equal(p.calls.length, 0)
  assert.ok(p.loadError.value)
})

test('client validation trims fields and prevents duplicate saves', async () => {
  const pending = deferred()
  const p = await workspace({ clientCreate: () => pending.promise }, 'clients')
  p.openCreate()
  p.form.clientName = '  '
  await p.save()
  p.form.clientName = '客户'
  p.form.clientType = 'UNKNOWN'
  await p.save()
  assert.equal(p.calls.length, 0)
  p.form.clientType = 'ENTERPRISE'
  p.form.phone = ' 010-12345678 '
  p.form.remark = ' 备注 '
  const first = p.save()
  await p.save()
  assert.equal(p.calls.filter(call => call.name === 'clientCreate').length, 1)
  assert.equal(p.calls[0].args[0].phone, '010-12345678')
  assert.equal(p.calls[0].args[0].remark, '备注')
  pending.resolve({})
  await first
  assert.equal(p.showDialog.value, false)
})

test('a late client save cannot close a new-account dialog', async () => {
  const pending = deferred()
  const p = await workspace({ clientUpdate: () => pending.promise }, 'clients')
  p.openEdit({ id: 1, clientName: '旧客户', clientType: 'PERSONAL' })
  const first = p.save()
  p.user.userInfo = { userId: 8 }
  p.user.token = 'b'
  await p.watches[1]()
  p.openCreate()
  p.form.clientName = '新客户'
  pending.resolve({})
  await first
  assert.equal(p.showDialog.value, true)
  assert.equal(p.form.clientName, '新客户')
  assert.equal(p.messages.some(message => message.kind === 'success'), false)
})

test('cancelling client deletion sends no request and shows no error', async () => {
  const p = await workspace({}, 'clients', {}, async () => { throw 'cancel' })
  await p.remove({ id: 1, clientName: '客户' })
  assert.equal(p.calls.length, 0)
  assert.equal(p.messages.length, 0)
  assert.equal(p.deletingIds.value.length, 0)
})

test('a deletion confirmation from a previous account cannot delete after switching', async () => {
  const pending = deferred()
  const p = await workspace({}, 'clients', {}, () => pending.promise)
  const first = p.remove({ id: 1, clientName: '旧客户' })
  p.user.userInfo = { userId: 8 }
  p.user.token = 'b'
  await p.watches[1]()
  pending.resolve()
  await first
  assert.equal(p.calls.some(call => call.name === 'clientDelete'), false)
})

test('client deletion is submitted once and recovers an emptied last page', async () => {
  const pending = deferred()
  let remaining = 21
  const p = await workspace({
    clientDelete: () => pending.promise,
    clientList: async () => ({ list: [], total: remaining }),
  }, 'clients', { page: '2' })
  const first = p.remove({ id: 1, clientName: '客户' })
  await p.remove({ id: 1, clientName: '客户' })
  await Promise.resolve()
  assert.equal(p.calls.filter(call => call.name === 'clientDelete').length, 1)
  remaining = 20
  pending.resolve({})
  await first
  assert.equal(p.page.value, 1)
  assert.equal(p.total.value, 20)
  assert.equal(p.deletingIds.value.length, 0)
})

test('client load failures can be retried and name-based case searches retain the name', async () => {
  let calls = 0
  const p = await workspace({ clientList: async () => {
    if (++calls === 1) throw new Error('offline')
    return { list: [{ id: 1, clientName: '北京公司' }], total: 1 }
  } }, 'clients')
  await p.load()
  assert.ok(p.loadError.value)
  await p.load()
  assert.equal(p.loadError.value, '')
  p.searchCases(p.clients.value[0])
  assert.equal(p.navigations[0].path, '/lawyer/cases')
  assert.equal(p.navigations[0].query.keyword, '北京公司')
})

test('linked cases are scoped by client ID even if names coincide', async () => {
  const clients = await workspace({}, 'clients')
  clients.linkedCases({ id: 17, clientName: '同名' })
  const target = clients.navigations[0]
  assert.equal(target.path, '/lawyer/cases')
  assert.equal(target.query.clientId, '17')
  const cases = await workspace({}, true, { ...target.query, keyword: '合同', page: '2' })
  await cases.load()
  assert.equal(cases.calls[0].args[0].clientId, '17')
  await cases.clearClient()
  assert.equal(cases.route.query.clientId, undefined)
  assert.equal(cases.route.query.keyword, '合同')
  assert.equal(cases.page.value, 1)
})

test('client lookup keeps the selected client, drops stale responses and clears on account change', async () => {
  const delayed = deferred()
  const cases = await workspace({ clientList: ({ keyword }) => keyword === 'old' ? delayed.promise : { list: [{ id: 8, clientName: '张三' }] } }, true)
  cases.openEdit({ caseName: '案件', clientId: 7, clientName: '原客户' })
  const pending = cases.findClients('old')
  await cases.findClients('张三')
  delayed.resolve({ list: [{ id: 9, clientName: '旧响应' }] })
  await pending
  assert.deepEqual(Array.from(cases.options.value, item => item.id), [7, 8])
  cases.form.clientId = 8
  cases.useClient(8)
  assert.equal(cases.form.clientName, '张三')
  cases.user.token = 'b'
  cases.user.userInfo = { userId: 22 }
  for (const callback of cases.watches) await callback()
  assert.equal(cases.form.clientId, null)
  assert.equal(cases.options.value.length, 0)
})

test('creating a linked case uses the selected client even when they have no cases yet', async () => {
  const p = await workspace({ clientById: async () => ({ id: 17, clientName: '甲公司' }) }, true, { clientId: '17' })
  p.openCreate()
  assert.equal(p.showDialog.value, false)
  await p.resolveClient()
  p.openCreate()
  assert.equal(p.form.clientId, 17)
  assert.equal(p.form.clientName, '甲公司')
  assert.equal(p.options.value[0].id, 17)
})

test('an older client lookup cannot prefill the next client or unscoped case', async () => {
  const pending = deferred()
  const p = await workspace({ clientById: id => id === '1' ? pending.promise : { id: 2, clientName: '新客户' } },
    true, { clientId: '1', caseId: '11' })
  const old = p.resolveClient()
  await p.filterByClient(2)
  await p.resolveClient()
  pending.resolve({ id: 1, clientName: '旧客户' })
  await old
  assert.equal(p.filterClient.value.id, 2)
  assert.equal(p.route.query.caseId, undefined)
  await p.clearClient()
  await p.resolveClient()
  p.openCreate()
  assert.equal(p.form.clientId, null)
  assert.equal(p.form.clientName, '')
})

test('case edits keep the original party while the directory shows the renamed client', async () => {
  const p = await workspace({}, true)
  p.openEdit({ id: 9, caseName: '租赁案', clientId: 4, clientName: '原名称', linkedClientName: '新名称' })
  assert.equal(p.options.value[0].clientName, '新名称')
  p.useClient(4)
  assert.equal(p.form.clientName, '原名称')
})

test('exact case filters accept one safe positive ID and clear it on demand', async () => {
  for (const id of [['3'], '0', '-1', '1.5', '9223372036854775807']) {
    const p = await workspace({}, true, { caseId: id })
    await p.load()
    assert.equal(p.calls[0].args[0].caseId, undefined)
  }
  const p = await workspace({}, true, { caseId: '3', status: 'IN_PROGRESS' })
  await p.load()
  assert.equal(p.calls[0].args[0].caseId, '3')
  await p.clearCase()
  assert.equal(p.route.query.caseId, undefined)
  assert.equal(p.route.query.status, 'IN_PROGRESS')
})
