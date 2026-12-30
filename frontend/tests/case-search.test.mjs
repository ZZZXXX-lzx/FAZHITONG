import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import vm from 'node:vm'
import { createRequire } from 'node:module'
import * as caseSource from '../pc-portal/src/utils/caseSource.js'
import * as highlight from '../pc-portal/src/utils/highlight.js'
import * as searchQuery from '../pc-portal/src/utils/searchQuery.js'

// Parse the actual Vue imports once. Inject the bindings into a fresh Script context
// without using the experimental vm.Module lifecycle for every page fixture.
const { babelParse } = createRequire(new URL('../pc-portal/package.json', import.meta.url))('vue/compiler-sfc')
const file = await readFile(new URL('../pc-portal/src/views/c/cases/CaseSearch.vue', import.meta.url), 'utf8')
let source = file.match(/<script setup>([\s\S]*?)<\/script>/)[1]
const imports = babelParse(source, { sourceType: 'module' }).program.body.filter(n => n.type === 'ImportDeclaration')
for (const node of imports.reverse()) {
  const bindings = node.specifiers.map(spec => {
    const name = spec.type === 'ImportDefaultSpecifier' ? 'default' : spec.imported.name
    return name + ': ' + spec.local.name
  })
  const statement = 'const { ' + bindings.join(', ') + ' } = mocks[' + JSON.stringify(node.source.value) + ']'
  source = source.slice(0, node.start) + statement + source.slice(node.end)
}

async function page(searchApi, query = {}, detail = {}) {
  const route = { query, fullPath: '/cases' }
  const watches = []
  const mounts = []
  const replacements = []
  const navigations = []
  const mocks = {
    vue: {
      ref: value => ({ value }),
      computed: get => ({ get value() { return get() } }),
      onMounted: callback => mounts.push(callback),
      watch: (get, callback) => watches.push(callback),
    },
    'vue-router': {
      useRoute: () => route,
      useRouter: () => ({ push: value => navigations.push(value), replace: async value => { replacements.push(value); route.query = value.query } }),
    },
    '@/utils/caseSource': caseSource,
    '@/utils/searchQuery': searchQuery,
    '../research/TextFinder.vue': { default: {} },
    '@/components/ResearchSessions.vue': { default: {} },
    '@/components/SearchReport.vue': { default: {} },
    '@/components/LibraryFreshness.vue': { default: {} },
    './PracticeLibrary.vue': { default: {} },
    './IpLibrary.vue': { default: {} },
    './OfficialCaseIndex.vue': { default: {} },
    '@/components/SavedSearches.vue': { default: {} },
    '@/views/c/research/ResearchEditor.vue': { default: {} },
    '@/utils/highlight': highlight,
    '@/utils/device': { useMobile: () => ({ value: false }) },
    '@/store/user': { useUserStore: () => ({ isLoggedIn: true }) },
    '@/api': { caseApi: { search: searchApi, stats: async () => ({}), ...detail }, regulationApi: detail },
  }
  const bindings = vm.runInNewContext(`"use strict";\n${source}\n({
    search, onPageChange, clearAllFilters, removeFilter, applyExample,
    keyword, causeName, courtName, caseYear, courtLevel, lawArticle,
    page, loading, cases, total, activeFilters, terms, restoreSearchQuery, loadResults, openRef, showDetail, currentCase, analyze, suggestion, lawRefs,
    sourceKind, sourceType, selectSource, caseYearText, publisher, changeSort, sort, switchCollection, returnToLaw,
    entryNumber, courtSource, isDemo, caseTitle, caseFacts, loadError, retryList
  })`, { mocks }, { filename: 'CaseSearch.vue' })
  return { ...bindings, route, replacements, watches, mounts, navigations }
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

test('mounting a bookmarked case search restores inputs and loads its page', async () => {
  const requests = []
  const p = await page(async params => { requests.push(params); return { list: [], total: 60 } },
    { keyword: '劳动合同', courtLevel: 'HIGH', page: '3' })
  await p.mounts[0]()
  assert.equal(p.keyword.value, '劳动合同')
  assert.equal(p.courtLevel.value, 'HIGH')
  assert.equal(p.page.value, 3)
  assert.equal(requests[0].page, 3)
  assert.equal(requests[0].keyword, '劳动合同')
  assert.equal(p.replacements.length, 0)
})

test('a newly mounted page restores the last submitted search from its URL', async () => {
  const search = async () => ({ list: [], total: 80 })
  const first = await page(search)
  first.keyword.value = '买卖合同'
  first.courtName.value = '北京'
  await first.search()
  await first.onPageChange(2)
  first.keyword.value = '没有提交的草稿'
  const next = await page(search, first.route.query)
  await next.mounts[0]()
  assert.equal(next.keyword.value, '买卖合同')
  assert.equal(next.courtName.value, '北京')
  assert.equal(next.page.value, 2)
})

test('external route changes restore the search without duplicate requests', async () => {
  let calls = 0
  const p = await page(async () => { calls++; return { list: [], total: 80 } })
  p.keyword.value = '合同'
  await p.search()
  await p.watches[0]()
  assert.equal(calls, 1)
  p.route.query = { keyword: '交通事故', page: '2' }
  await p.watches[0]()
  assert.equal(calls, 2)
  assert.equal(p.keyword.value, '交通事故')
  assert.equal(p.page.value, 2)
})

test('restored pages beyond the current result count recover to the last page', async () => {
  const requests = []
  const p = await page(async params => { requests.push(params); return { list: [], total: 25 } },
    { keyword: '合同', page: '5' })
  await p.mounts[0]()
  assert.equal(p.page.value, 2)
  assert.equal(requests.length, 2)
  assert.equal(requests[1].page, 2)
  assert.equal(p.route.query.page, '2')
})

test('opening a reference carries a return link to the exact case search', async () => {
  const p = await page(async () => ({ list: [], total: 0 }))
  p.route.fullPath = '/cases?keyword=劳动合同&page=2'
  p.openRef({ regulationId: 7, articleNo: '第十条' })
  assert.equal(p.navigations[0].path, '/regulations')
  assert.equal(p.navigations[0].query.fromCase, p.route.fullPath)
  assert.equal(p.navigations[0].query.article, '第十条')
})

test('case detail and AI responses cannot overwrite another case or its recorded basis', async () => {
  const first = deferred(), oldAnalysis = deferred(), oldRefs = deferred()
  const pageState = await page(null, {}, {
    getById: id => id === 1 ? first.promise : Promise.resolve({ id, fullText: '案卷', judgmentBasis: String(id) }),
    resolveRefs: basis => basis === '2' ? oldRefs.promise : Promise.resolve([{ lawTitle: basis }]),
    analysis: id => id === 2 ? oldAnalysis.promise : Promise.resolve({ basis: '模型建议' }),
  })
  const slow = pageState.showDetail({ id: 1 })
  await pageState.showDetail({ id: 2, score: 5 })
  first.resolve({ id: 1 })
  await slow
  assert.equal(pageState.currentCase.value.id, 2)
  assert.equal(pageState.currentCase.value.score, 5)
  assert.equal(pageState.suggestion.value, null)
  const analyzing = pageState.analyze()
  await pageState.showDetail({ id: 3 })
  await pageState.analyze()
  oldRefs.resolve([{ lawTitle: '2' }])
  oldAnalysis.resolve({ basis: '旧建议' })
  await analyzing
  assert.equal(pageState.suggestion.value.basis, '模型建议')
  assert.equal(pageState.currentCase.value.judgmentBasis, '3')
  assert.equal(pageState.lawRefs.value[0].lawTitle, '3')
})

test('only official guidance links use the title and facts from a published case', async () => {
  const p = await page(async () => ({}))
  const row = {
    source: 'https://www.court.gov.cn/shenpan/xiangqing/450721.html',
    causeName: '确认劳动关系纠纷',
    abstractText: '指导性案例237号：示例标题\n第一段\n第二段',
  }
  assert.equal(p.courtSource(row), row.source)
  assert.equal(p.caseTitle(row), '指导性案例237号：示例标题')
  assert.equal(p.caseFacts(row), '第一段\n第二段')
  assert.equal(p.isDemo(row), false)
  for (const source of ['https://www.court.gov.cn.example.com/shenpan/xiangqing/1.html', '本地演示案例', 'SEED_REF', null]) {
    assert.equal(p.courtSource({ source }), null)
    assert.equal(p.caseTitle({ ...row, source }), row.causeName)
  }
  assert.equal(p.isDemo({ source: '本地演示案例' }), true)
  assert.equal(p.isDemo({ source: 'SEED_REF' }), true)
})

test('retrying a failed case list preserves the submitted keyword and clears the error', async () => {
  const calls = []
  const p = await page(async ({ keyword }) => {
    calls.push(keyword)
    if (calls.length === 1) throw new Error('offline')
    return { list: [{ id: 237 }], total: 1 }
  })
  p.keyword.value = '指导案例237号'
  await p.search()
  assert.equal(p.loadError.value, true)
  p.keyword.value = '尚未提交'
  await p.retryList()
  assert.deepEqual(calls, ['指导案例237号', '指导案例237号'])
  assert.equal(p.cases.value[0].id, 237)
  assert.equal(p.loadError.value, false)
})

test('official batch references use the publisher URL without the internal identity', async () => {
  const p = await page()
  const base = 'https://www.spp.gov.cn/spp/zgjdxal/202612/t20261201_1234.shtml'
  const code = '1a'.repeat(16)
  for (const [prefix, kind] of [['case', 'spp'], ['procuratorial', 'procuratorial']]) {
    const item = { source: base + '#' + prefix + '-' + code, caseYear: '2026' }
    assert.equal(p.sourceKind(item), kind)
    assert.equal(p.courtSource(item), base)
    assert.equal(p.publisher(item), '最高人民检察院')
    assert.equal(p.caseYearText(item), '2026 年发布')
  }
  const court = 'https://www.court.gov.cn/zixun/xiangqing/12345.html#case-' + code
  assert.equal(p.sourceKind({ source: court }), 'court')
  assert.equal(p.publisher({ source: court }), '最高人民法院')
  for (const source of [base, base + '#case-ab', court + '?x', court.replace('gov.cn', 'gov.cn.evil.example'),
    base.replace('gov.cn', 'gov.cn@evil.example') + '#case-' + code]) {
    assert.equal(p.courtSource({ source }), null)
    assert.equal(p.sourceKind({ source }), '')
  }
})

test('publisher filters round trip through the search URL, pagination and removal', async () => {
  const calls = []
  const p = await page(async params => { calls.push(params); return { list: [], total: 60 } },
    { sourceType: 'court', keyword: '仲裁' })
  p.restoreSearchQuery()
  assert.equal(p.sourceType.value, 'court')
  await p.selectSource('procuratorial')
  assert.equal(calls.at(-1).sourceType, 'procuratorial')
  assert.equal(p.route.query.sourceType, 'procuratorial')
  assert.equal(p.activeFilters.value.find(f => f.field === 'sourceType').value, '最高检指导性案例')
  await p.onPageChange(2)
  assert.equal(calls.at(-1).sourceType, 'procuratorial')
  await p.removeFilter('sourceType')
  assert.equal(calls.at(-1).sourceType, undefined)
  assert.equal(p.route.query.sourceType, undefined)
  assert.equal(calls.at(-1).keyword, '仲裁')
  p.route.query = { sourceType: 'unknown' }
  p.restoreSearchQuery()
  assert.equal(p.sourceType.value, '')
})

test('case ordering applies to submitted filters across pages and clears invalid choices', async () => {
  const requests = []
  const p = await page(async params => { requests.push(params); return { list: [], total: 101 } },
    { sort: 'oldest', page: '2', keyword: '刑事' })
  await p.mounts[0]()
  assert.equal(requests[0].sort, 'oldest')
  p.keyword.value = '草稿'
  await p.changeSort('newest')
  assert.equal(requests.at(-1).keyword, '刑事')
  assert.equal(requests.at(-1).page, 1)
  await p.onPageChange(2)
  assert.equal(requests.at(-1).sort, 'newest')
  assert.equal(p.route.query.sort, 'newest')
  await p.changeSort('bad')
  assert.equal(requests.at(-1).sort, undefined)
  assert.equal(p.sort.value, 'relevance')
})

test('case and court directories carry only the keyword and validated law return path between collections', async () => {
  const back = '/regulations?law=12&article=第七条'
  const p = await page(async () => ({ list: [], total: 1 }), { keyword: '劳动', sourceType: 'guidance', fromLaw: back })
  await p.mounts[0]()
  p.switchCollection(true)
  assert.deepEqual({ ...p.navigations.at(-1).query }, { view: 'links', keyword: '劳动', fromLaw: back })
  p.route.query = { view: 'links', feed: 'ipc', keyword: '专利', fromLaw: back }
  p.switchCollection(false)
  assert.deepEqual({ ...p.navigations.at(-1).query }, { keyword: '专利', fromLaw: back })
  for (const path of ['//example.com', '/regulations-other', 'javascript:bad', [back], 1]) {
    p.route.query.fromLaw = path
    assert.equal(p.returnToLaw.value, '')
  }
})

test('a direct visit to the court directory does not issue a local case search', async () => {
  let calls = 0
  const p = await page(async () => { calls++; return { list: [], total: 1 } }, { view: 'links' })
  await p.mounts[0]()
  assert.equal(calls, 0)
  p.route.query = {}
  await p.watches[0]({}, { view: 'links' })
  assert.equal(calls, 1)
})

test('reference filters survive bookmarks and keep third-party sources distinct', async () => {
  const calls = []
  const id = '2025-06-1-054-001'
  const p = await page(async params => { calls.push(params); return { list: [], total: 0 } },
    { sourceType: 'reference', keyword: id })
  p.restoreSearchQuery()
  await p.search()
  assert.equal(calls.at(-1).sourceType, 'reference')
  assert.equal(calls.at(-1).keyword, id)
  const row = { source: '人民法院案例库参考案例（CaseReaderCN 整理版，待对照官方原文） ' + id, abstractText: '案名\n事实' }
  assert.equal(p.entryNumber(row), id)
  assert.equal(p.caseTitle(row), '案名')
  assert.equal(p.courtSource(row), null)
  assert.equal(p.entryNumber({source: 'https://example.org/' + id}), '')
})
