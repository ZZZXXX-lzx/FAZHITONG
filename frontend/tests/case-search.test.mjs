import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import vm from 'node:vm'

// Execute the real page script with isolated framework/API boundaries.
async function page(searchApi) {
  const file = await readFile(new URL('../pc-portal/src/views/c/cases/CaseSearch.vue', import.meta.url), 'utf8')
  const source = file.match(/<script setup>([\s\S]*?)<\/script>/)[1]
  const context = vm.createContext({})
  const mocks = {
    vue: {
      ref: value => ({ value }),
      computed: get => ({ get value() { return get() } }),
      onMounted: () => {},
    },
    'vue-router': { useRouter: () => ({ push: () => {} }) },
    '@/utils/device': { isMobileDevice: () => false },
    '@/api': { caseApi: { search: searchApi }, regulationApi: {} },
  }
  const module = new vm.SourceTextModule(`${source}\nexport {
    search, onPageChange, clearAllFilters, removeFilter, applyExample,
    keyword, causeName, courtName, caseYear, courtLevel, lawArticle,
    page, loading, cases, total, activeFilters, terms
  }`, { context })
  await module.link(name => {
    const exports = mocks[name]
    return new vm.SyntheticModule(Object.keys(exports), function () {
      for (const [key, value] of Object.entries(exports)) this.setExport(key, value)
    }, { context })
  })
  await module.evaluate()
  return module.namespace
}

function deferred() {
  let resolve, reject
  const promise = new Promise((yes, no) => { resolve = yes; reject = no })
  return { promise, resolve, reject }
}

test('pagination keeps the submitted filters and requests the selected page', async () => {
  const requests = []
  const p = await page(async params => { requests.push(params); return { list: [], total: 60 } })
  p.keyword.value = ' 劳动合同 '
  await p.search()
  p.keyword.value = '尚未提交的内容'
  await p.onPageChange(2)
  assert.equal(requests[1].page, 2)
  assert.equal(requests[1].keyword, '劳动合同')
  assert.equal(p.page.value, 2)
  assert.equal(p.terms.value[0], '劳动合同')
  await p.search()
  assert.equal(requests[2].page, 1)
  assert.equal(requests[2].keyword, '尚未提交的内容')
})

test('all six filters are visible and clear-all removes every condition', async () => {
  const requests = []
  const p = await page(async params => { requests.push(params); return { list: [], total: 1 } })
  for (const field of ['keyword', 'causeName', 'courtName', 'caseYear', 'courtLevel', 'lawArticle']) {
    p[field].value = field === 'courtLevel' ? 'HIGH' : 'test'
  }
  await p.search()
  assert.equal(p.activeFilters.value.length, 6)
  assert.equal(p.activeFilters.value.find(f => f.field === 'courtLevel').value, '高级法院')
  await p.clearAllFilters()
  assert.equal(p.activeFilters.value.length, 0)
  for (const field of ['keyword', 'causeName', 'courtName', 'caseYear', 'courtLevel', 'lawArticle']) {
    assert.equal(requests.at(-1)[field], undefined)
  }
})

test('examples and removable tags clear hidden advanced filters', async () => {
  const p = await page(async () => ({ list: [], total: 0 }))
  p.courtLevel.value = 'HIGH'
  p.lawArticle.value = '民法典577条'
  await p.search()
  await p.removeFilter('courtLevel')
  assert.equal(p.courtLevel.value, '')
  await p.removeFilter('lawArticle')
  assert.equal(p.lawArticle.value, '')
  p.courtLevel.value = 'HIGH'
  p.lawArticle.value = '民法典577条'
  await p.applyExample({ keyword: '交通事故', caseYear: 2024 })
  assert.equal(p.activeFilters.value.length, 2)
  assert.equal(p.lawArticle.value, '')
  assert.equal(p.courtLevel.value, '')
})

for (const failure of [false, true]) {
  test(`a late ${failure ? 'failed' : 'successful'} search cannot replace newer results`, async () => {
    const old = deferred(), next = deferred()
    let calls = 0
    const p = await page(() => ++calls === 1 ? old.promise : next.promise)
    p.keyword.value = 'old'
    const first = p.search()
    p.keyword.value = 'new'
    const second = p.search()
    next.resolve({ list: [{ id: 2 }], total: 1 })
    await second
    if (failure) old.reject(new Error('offline'))
    else old.resolve({ list: [{ id: 1 }], total: 100 })
    await first
    assert.equal(p.cases.value[0].id, 2)
    assert.equal(p.total.value, 1)
    assert.equal(p.loading.value, false)
  })
}

test('an old response cannot dismiss the loading state of a newer request', async () => {
  const old = deferred(), next = deferred()
  let calls = 0
  const p = await page(() => ++calls === 1 ? old.promise : next.promise)
  const first = p.search()
  const second = p.search()
  old.resolve({ list: [], total: 0 })
  await first
  assert.equal(p.loading.value, true)
  next.resolve({ list: [], total: 0 })
  await second
  assert.equal(p.loading.value, false)
})
