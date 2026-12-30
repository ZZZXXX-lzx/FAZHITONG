import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import vm from 'node:vm'
import * as regulation from '../pc-portal/src/utils/regulation.js'
import * as highlight from '../pc-portal/src/utils/highlight.js'
import * as searchQuery from '../pc-portal/src/utils/searchQuery.js'

test('missing regulation status is never presented as effective', () => {
  for (const value of [undefined, null, '', '  ', 0, {}]) {
    assert.deepEqual(regulation.regulationStatus(value), { text: '状态未标注', type: 'info' })
  }
  assert.equal(regulation.regulationStatus(' 已废止 ').text, '已废止')
  assert.equal(regulation.regulationStatus('现行有效').type, 'success')
})

test('article references match whole ordinals instead of substrings', () => {
  const articles = [
    { id: 11, articleNo: '第十一条' },
    { id: 110, articleNo: '第一百一十条' },
    { id: 10, articleNo: '第十条' },
  ]
  for (const reference of ['第十条', '第10条', '１０', '第十条第一款']) {
    assert.equal(regulation.findReferencedArticle(articles, reference)?.id, 10)
  }
  assert.equal(regulation.findReferencedArticle(articles.slice(0, 2), '第十条'), null)
})

test('large Chinese ordinals and inserted articles retain exact identities', () => {
  const articles = [
    { id: 577, articleNo: '第五百七十七条' },
    { id: 1010, articleNo: '第一千零一十条' },
    { id: 10, articleNo: '第十条' },
    { id: 1001, articleNo: '第十条之一' },
  ]
  assert.equal(regulation.findReferencedArticle(articles, '第577条')?.id, 577)
  assert.equal(regulation.findReferencedArticle(articles, '第1010条')?.id, 1010)
  assert.equal(regulation.findReferencedArticle(articles, '第10条之1')?.id, 1001)
  assert.equal(regulation.findReferencedArticle(articles, '第10条')?.id, 10)
})

test('missing, unsupported or ambiguous article references require manual checking', () => {
  const articles = [{ id: 1, articleNo: '第十条' }, { id: 2, articleNo: '第10条' }, { id: 3, articleNo: '第一条' }]
  for (const reference of ['', null, ['第十条'], '第零条', '第九条', '第十条附注', '第十十条', '第一二十条', '第1一条']) {
    assert.equal(regulation.findReferencedArticle(articles, reference), null)
  }
  assert.equal(regulation.findReferencedArticle(articles, '第十条'), null)
})

async function page(getDetail, search = async () => ({ total: 0 }), query = {}) {
  const file = await readFile(new URL('../pc-portal/src/views/c/regulations/RegulationLibrary.vue', import.meta.url), 'utf8')
  const source = file.match(/<script setup>([\s\S]*?)<\/script>/)[1]
  const scrolled = []
  const route = { query }
  const watches = []
  const replacements = []
  const navigations = []
  const context = vm.createContext({ document: {
    getElementById: id => ({ scrollIntoView: () => scrolled.push(id) }),
  } })
  const mocks = {
    vue: {
      ref: value => ({ value }),
      computed: get => ({ get value() { return get() } }),
      onMounted: () => {}, watch: (get, callback) => watches.push(callback),
      nextTick: callback => Promise.resolve().then(() => callback?.()),
    },
    'vue-router': {
      useRoute: () => route,
      useRouter: () => ({
        replace: async value => { replacements.push(value); route.query = value.query },
        resolve: ({ path, query }) => ({ fullPath: path + '?' + new URLSearchParams(query) }),
        push: value => navigations.push(value),
      }),
    },
    'element-plus': { ElMessage: { error: () => {} } },
    '@/utils/highlight': highlight,
    '@/utils/device': { useMobile: () => ({ value: false }) },
    '@/utils/regulation': regulation,
    '@/utils/searchQuery': searchQuery,
    '../research/TextFinder.vue': { default: {} },
    '@/components/SearchReport.vue': { default: {} },
    '@/components/LibraryFreshness.vue': { default: {} },
    './ArticleExcerpt.vue': { default: {} },
    './EditionCompare.vue': { default: {} },
    '@/components/SavedSearches.vue': { default: {} },
    '@/views/c/research/ResearchEditor.vue': { default: {} },
    '@/api': { regulationApi: { getDetail, search } },
  }
  const module = new vm.SourceTextModule(`${source}\nexport {
    openDetail, openById, closeDetail, detail, allArticles, highlightedId,
    activeIdx, detailLoading, detailError, referenceNotice, fetchCounts, stats, detailSource,
    restoreSearchQuery, applySearch, applySavedSearch, onPageChange, keyword, lawType, page, activeTerms, load, list, total, loading, returnToCases,
    articleKeyword, filteredArticles, loadError, retryList, setEdition, editionFilter, titleOnly, findCases
  }`, { context })
  await module.link(name => {
    const exports = mocks[name]
    return new vm.SyntheticModule(Object.keys(exports), function () {
      for (const [key, value] of Object.entries(exports)) this.setExport(key, value)
    }, { context })
  })
  await module.evaluate()
  return { ...module.namespace, scrolled, route, replacements, watches, navigations }
}

function deferred() {
  let resolve, reject
  const promise = new Promise((yes, no) => { resolve = yes; reject = no })
  return { promise, resolve, reject }
}

test('an unresolved reference shows a notice without falling back to the first article', async () => {
  const p = await page(async () => ({ id: 1, articles: [{ id: 11, articleNo: '第十一条' }] }))
  await p.openById(1, '第十条')
  assert.equal(p.highlightedId.value, null)
  assert.equal(p.activeIdx.value, -1)
  assert.ok(p.referenceNotice.value)
  assert.equal(p.scrolled.length, 0)
})

test('a resolved reference scrolls to the exact article', async () => {
  const p = await page(async () => ({ id: 1, articles: [
    { id: 11, articleNo: '第十一条' }, { id: 10, articleNo: '第十条' },
  ] }))
  await p.openById(1, '第10条第一款')
  assert.equal(p.highlightedId.value, 10)
  assert.equal(p.activeIdx.value, 1)
  assert.deepEqual(p.scrolled, ['art-10'])
  assert.equal(p.referenceNotice.value, '')
  await p.openDetail({ id: 1 })
  assert.equal(p.highlightedId.value, null)
  assert.equal(p.activeIdx.value, -1)
})

for (const failure of [false, true]) {
  test(`a late ${failure ? 'failed' : 'successful'} detail request cannot replace the selected law`, async () => {
    const old = deferred(), next = deferred()
    let calls = 0
    const p = await page(() => ++calls === 1 ? old.promise : next.promise)
    const first = p.openDetail({ id: 1 })
    const second = p.openDetail({ id: 2 })
    next.resolve({ id: 2, articles: [{ id: 20, articleNo: '第一条' }] })
    await second
    if (failure) old.reject(new Error('offline'))
    else old.resolve({ id: 1, articles: [{ id: 10, articleNo: '第一条' }] })
    await first
    assert.equal(p.detail.value.id, 2)
    assert.equal(p.allArticles.value[0].id, 20)
    assert.equal(p.detailError.value, '')
    assert.equal(p.detailLoading.value, false)
  })
}

test('closing a pending detail prevents later writes and scrolls', async () => {
  const pending = deferred()
  const p = await page(() => pending.promise)
  const loading = p.openById(1, '第一条')
  p.closeDetail()
  pending.resolve({ id: 1, articles: [{ id: 1, articleNo: '第一条' }] })
  await loading
  assert.equal(p.allArticles.value.length, 0)
  assert.equal(p.scrolled.length, 0)
  assert.equal(p.detailLoading.value, false)
})

test('a detail load failure is distinguishable from an empty article collection', async () => {
  const p = await page(async () => { throw new Error('offline') })
  await p.openDetail({ id: 1 })
  assert.ok(p.detailError.value)
  assert.equal(p.allArticles.value.length, 0)
  assert.equal(p.detailLoading.value, false)
})

test('unavailable counts stay unknown while a real empty collection shows zero', async () => {
  let calls = 0
  const p = await page(async () => null, async () => {
    if (++calls === 1) throw new Error('offline')
    return { total: calls === 2 ? 0 : undefined }
  })
  await p.fetchCounts()
  assert.equal(p.stats.value[0].count, null)
  assert.equal(p.stats.value[1].count, 0)
  assert.equal(p.stats.value[2].count, null)
})

test('the selected regulation exposes only a usable source link', async () => {
  const p = await page(async id => ({ id, sourceUrl: id === 1 ? 'https://example.com/law/1' : 'javascript:alert(1)' }))
  await p.openDetail({ id: 1 })
  assert.equal(p.detailSource.value?.host, 'example.com')
  await p.openDetail({ id: 2 })
  assert.equal(p.detailSource.value, null)
})

test('regulation search restores its submitted query and paginates without draft input', async () => {
  const requests = []
  const p = await page(async () => null, async params => {
    requests.push(params)
    return { list: [], total: 36 }
  }, { keyword: '劳动', lawType: '法律', page: '2', law: '7', article: '第十条' })
  p.restoreSearchQuery()
  await p.load(false)
  assert.equal(p.keyword.value, '劳动')
  assert.equal(p.lawType.value, '法律')
  assert.equal(requests[0].page, 2)
  p.keyword.value = '草稿'
  await p.onPageChange(3)
  assert.equal(requests[1].keyword, '劳动')
  assert.equal(p.activeTerms.value[0], '劳动')
  assert.equal(p.route.query.page, '3')
  assert.equal(p.route.query.law, '7')
  assert.equal(p.route.query.article, '第十条')
  await p.applySearch()
  assert.equal(requests[2].keyword, '草稿')
  assert.equal(requests[2].page, 1)
  assert.equal(p.route.query.page, undefined)
})

test('a late regulation search cannot replace a newer route search', async () => {
  const old = deferred(), next = deferred()
  let calls = 0
  const p = await page(async () => null, () => ++calls === 1 ? old.promise : next.promise)
  p.keyword.value = 'old'
  const first = p.applySearch()
  p.route.query = { keyword: 'new', page: '2' }
  const second = p.watches.at(-1)()
  next.resolve({ list: [{ id: 2 }], total: 30 })
  await second
  old.resolve({ list: [{ id: 1 }], total: 100 })
  await first
  assert.equal(p.list.value[0].id, 2)
  assert.equal(p.keyword.value, 'new')
  assert.equal(p.page.value, 2)
  assert.equal(p.loading.value, false)
})

test('regulation searches preserve the validated return link to case results', async () => {
  const back = '/cases?keyword=劳动合同&page=2'
  const p = await page(async () => null, async () => ({ list: [], total: 18 }),
    { law: '7', article: '第十条', fromCase: back })
  assert.equal(p.returnToCases.value, back)
  p.keyword.value = '民法典'
  await p.applySearch()
  assert.equal(p.route.query.fromCase, back)
  assert.equal(p.route.query.law, '7')
})

test('reusing a saved regulation search replaces draft conditions and starts on page one', async () => {
  const requests = []
  const p = await page(async () => null, async params => { requests.push(params); return { list: [], total: 30 } })
  p.keyword.value = '未提交的内容'
  p.lawType.value = '法律'
  p.page.value = 3
  await p.applySavedSearch({ keyword: '合同', lawType: '司法解释' })
  assert.equal(requests[0].keyword, '合同')
  assert.equal(requests[0].lawType, '司法解释')
  assert.equal(requests[0].page, 1)
  assert.equal(p.route.query.keyword, '合同')
})

test('numbered queries open the matching article and distinguish inserted articles in the directory', async () => {
  const articles = [
    { id: 7, articleNo: '第七条', content: '条文内容' },
    { id: 8, articleNo: '第七条之一', content: '插入条文' },
    { id: 9, articleNo: '第八条', content: '第七条的引用' },
  ]
  const law = { id: 13, title: '示例法', matchArticles: [articles[1]] }
  const p = await page(async () => ({ ...law, articles }))
  p.keyword.value = '示例法第7条之1'
  await p.applySearch()
  await p.openDetail(law)
  assert.equal(p.highlightedId.value, 8)
  assert.equal(p.activeIdx.value, 1)
  for (const [value, id] of [['７', 7], ['第七条', 7], ['7条之1', 8], ['引用', 9]]) {
    p.articleKeyword.value = value
    assert.equal(p.filteredArticles.value.length, 1)
    assert.equal(p.filteredArticles.value[0].id, id)
  }
  p.keyword.value = '《示例法》'
  await p.applySearch()
  await p.openDetail(law)
  assert.equal(p.highlightedId.value, null)
  assert.equal(p.filteredArticles.value.length, 3)
})

test('a failed regulation search is retriable and distinct from a valid empty result', async () => {
  const calls = []
  const p = await page(async () => ({}), async ({ keyword }) => {
    if (keyword) {
      calls.push(keyword)
      if (calls.length === 1) throw new Error('offline')
    }
    return { list: [], total: 0 }
  })
  p.keyword.value = '民法典第577条'
  await p.applySearch()
  assert.equal(p.loadError.value, true)
  p.keyword.value = '尚未提交'
  await p.retryList()
  assert.deepEqual(calls, ['民法典第577条', '民法典第577条'])
  assert.equal(p.loadError.value, false)
  assert.equal(p.total.value, 0)
})

test('title and edition filters restore and stay applied to the correct page', async () => {
  const calls = []
  const p = await page(null, async params => { calls.push(params); return { total: 100, list: [] } },
    { keyword: '公司法', edition: 'history', titleOnly: 'true', page: '2' })
  assert.equal(p.restoreSearchQuery(), true)
  assert.equal(p.titleOnly.value, true)
  assert.equal(p.editionFilter.value, 'history')
  await p.onPageChange(3)
  assert.equal(calls.at(-1).edition, 'history')
  assert.equal(calls.at(-1).titleOnly, 'true')
  await p.setEdition('recent')
  assert.equal(calls.at(-1).page, 1)
  assert.equal(p.route.query.edition, 'recent')
  await p.applySavedSearch({ keyword: '专利' })
  assert.equal(p.route.query.edition, undefined)
  assert.equal(p.titleOnly.value, false)
})

test('searching by provision links back to the precise edition, article, and filters', async () => {
  const p = await page(async () => ({ id: 4, title: '中华人民共和国劳动合同法', articles: [] }),
    undefined, { page: '3', titleOnly: 'true', keyword: '劳动' })
  p.restoreSearchQuery()
  await p.openById('4')
  p.findCases({ articleNo: '第七条' })
  const target = p.navigations[0]
  assert.equal(target.path, '/cases')
  assert.equal(target.query.lawArticle, '《中华人民共和国劳动合同法》第七条')
  const back = new URL(target.query.fromLaw, 'https://example.org/')
  assert.equal(back.pathname, '/regulations')
  assert.deepEqual(Object.fromEntries(back.searchParams), { law: '4', article: '第七条', page: '3', titleOnly: 'true', keyword: '劳动' })
})

test('article groups retain inserted articles and deduplicate in document order', () => {
  const rows = ['第九条', '第十条', '第十条之一', '第十一条', '第十二条'].map(articleNo => ({ articleNo }))
  for (const q of ['１２，１０-１１、11', '第十条至第十二条', '10、10条之1、11~12']) {
    assert.deepEqual(regulation.articleSelection(rows, q), rows.slice(1))
  }
  for (const q of ['9-13', '12至9', '9、', '9、13', '9-10-11']) {
    assert.deepEqual(regulation.articleSelection(rows, q), [])
  }
  assert.deepEqual(regulation.articleSelection([...rows, rows[0]], '9-11'), [])
  assert.equal(regulation.articleSelection(rows, '合同、协议'), null)
  assert.equal(regulation.articleSelection(rows, '第十条之一'), null)
})

test('条号缺失或有多个同号条文时不误摘正文引用，可显式用正文检索', async () => {
  const articles = [
    { id: 1, articleNo: '第一条', content: '引用第十条以及2000年' },
    { id: 2, articleNo: '第二条', content: '甲' },
    { id: 3, articleNo: '第二条', content: '乙' },
  ]
  const p = await page(async () => ({ id: 100, articles }))
  await p.openDetail({ id: 100 })
  for (const value of ['第十条', '第二条', '2000', '正文：']) {
    p.articleKeyword.value = value
    assert.equal(p.filteredArticles.value.length, 0)
  }
  for (const value of ['正文：第十条', '正文: 2000']) {
    p.articleKeyword.value = value
    assert.equal(p.filteredArticles.value[0].id, 1)
  }
})

test('摘录保留历史版本、来源和附加条号，拒绝空正文及不可信链接', () => {
  const law = { title: '示例法', status: '收录版本', editionLabel: '历史版本', sourceUrl: 'https://example.org/a' }
  const rows = [{ articleNo: '第七条', content: '甲' }, { articleNo: '第七条之一', content: '第七条之一　乙' }]
  const text = regulation.articleExcerpt(law, rows)
  assert.match(text, /版本：历史版本/)
  assert.match(text, /来源：https:\/\/example.org\/a/)
  assert.ok(text.endsWith('第七条　甲\n\n第七条之一　乙'))
  assert.throws(() => regulation.articleExcerpt(law, [{ content: ' ' }]), /缺少正文/)
  const unsafe = regulation.articleExcerpt({ ...law, sourceUrl: 'javascript:alert(1)' }, rows)
  assert.ok(!unsafe.includes('javascript:'))
})
