import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import vm from 'node:vm'

function deferred() {
  let resolve, reject
  const promise = new Promise((yes, no) => { resolve = yes; reject = no })
  return { promise, resolve, reject }
}

// Run the actual panel and composable scripts with no browser, storage or network.
async function panel(kind, api, confirm = async () => {}, props = {}, emit = () => {}) {
  const tasks = kind === 'tasks'
  const path = tasks ? 'views/lawyer/home/LawyerTasks.vue' : 'composables/useDocumentRecords.js'
  const raw = await readFile(new URL('../pc-portal/src/' + path, import.meta.url), 'utf8')
  const source = tasks ? raw.match(/<script setup>([\s\S]*?)<\/script>/)[1] +
    '\nexport const panel = { records: rows, load, page, total, loading, error, done, openEditor, save, change, form, conflict, visible, findCases, options }'
    : raw + '\nexport const panel = useDocumentRecords(5)'
  const cleanups = []
  const context = vm.createContext({ defineExpose: () => {}, defineProps: () => props, defineEmits: () => emit, clearTimeout })
  const modules = {
    vue: {
      defineAsyncComponent: loader => ({ loader }),
      ref: value => ({ value }), reactive: value => value, onMounted: () => {},
      onBeforeUnmount: callback => cleanups.push(callback),
    },
    'element-plus': { ElMessageBox: { confirm } },
    '@/composables/useBusinessDay': { useBusinessDay: () => ({ value: '2026-12-26' }) },
    '@/api': { consultationApi: api, documentApi: api },
  }
  const module = new vm.SourceTextModule(source, { context })
  await module.link(name => new vm.SyntheticModule(Object.keys(modules[name]), function () {
    for (const [key, value] of Object.entries(modules[name])) this.setExport(key, value)
  }, { context }))
  await module.evaluate()
  return { ...module.namespace.panel, unmount: () => cleanups.forEach(callback => callback()) }
}

test('case tasks always list and write in the selected matter, even if the form contains an old selection', async () => {
  const loaded = [], changed = []
  let saved
  const view = await panel('tasks', {
    tasks: params => { loaded.push(params.caseId); return { list: [], total: 0 } },
    createTask: payload => { saved = payload },
  }, undefined, { caseId: 37 }, event => changed.push(event))
  view.openEditor()
  view.form.title = '核对委托书'
  view.form.caseId = 9
  await view.save()
  assert.equal(saved.caseId, 37)
  assert.deepEqual(loaded, [37])
  assert.deepEqual(changed, ['changed'])
})

for (const kind of ['tasks', 'records']) {
  test(kind + ' ignores stale pages, including failures after a successful refresh', async () => {
    const slow = deferred()
    const view = await panel(kind, { [kind]: ({ page }) => page === 1 ? slow.promise : { total: 6, list: [{ id: 6 }] } })
    const last = view.load(1)
    await view.load(2)
    slow.reject(new Error('offline'))
    await last
    assert.equal(view.records.value[0].id, 6)
    assert.equal(view.error.value, false)
    assert.equal(view.loading.value, false)
  })

  test(kind + ' returns to the last available page after deletion and supports retry', async () => {
    const pages = []
    let offline = true
    const view = await panel(kind, { [kind]: async ({ page, size }) => {
      assert.equal(size, 5)
      if (offline) throw new Error('offline')
      pages.push(page)
      return { total: 8, list: page === 2 ? [{ id: 8 }] : [] }
    } })
    await view.load(3)
    assert.equal(view.error.value, true)
    offline = false
    await view.load()
    assert.deepEqual(pages, [3, 2])
    assert.equal(view.records.value[0].id, 8)
    assert.equal(view.error.value, false)
  })

  test(kind + ' cannot display the previous account’s response after unmount', async () => {
    const pending = deferred()
    const view = await panel(kind, { [kind]: () => pending.promise })
    const load = view.load()
    view.unmount()
    pending.resolve({ total: 1, list: [{ id: 9 }] })
    await load
    assert.equal(view.records.value.length, 0)
  })
}

test('task conflict retains the draft, refreshes the list and prevents a repeat write', async () => {
  let updates = 0
  const view = await panel('tasks', {
    tasks: () => ({ total: 1, list: [{ id: 6, revision: 2, title: '新版' }] }),
    editTask: async (item, data) => {
      updates++
      assert.equal(item.revision, 1)
      assert.equal(data.title, '草稿')
      throw { response: { status: 409 } }
    },
  })
  view.openEditor({ id: 6, revision: 1, title: '旧版' })
  view.form.title = '草稿'
  await view.save()
  await view.save()
  assert.equal(view.conflict.value, true)
  assert.equal(view.visible.value, true)
  assert.equal(view.form.title, '草稿')
  assert.equal(view.records.value[0].revision, 2)
  assert.equal(updates, 1)
})

test('task delete confirmation after account change cannot submit a request', async () => {
  const confirm = deferred()
  let deletes = 0
  const view = await panel('tasks', { deleteTask: () => { deletes++ } }, () => confirm.promise)
  const deletion = view.change({ id: 3, title: '任务' }, 'delete')
  view.unmount()
  confirm.resolve()
  await deletion
  assert.equal(deletes, 0)
})

test('editing another task invalidates a pending case lookup', async () => {
  const old = deferred()
  const view = await panel('tasks', { caseList: () => old.promise })
  view.openEditor({ id: 3, title: '任务甲' })
  const request = view.findCases('合同')
  view.openEditor({ id: 4, title: '任务乙', caseId: 55, caseName: '乙案' })
  old.resolve({ list: [{ id: 99, caseName: '甲案' }] })
  await request
  assert.equal(view.options.value[0].id, 55)
  assert.equal(view.options.value.length, 1)
})
