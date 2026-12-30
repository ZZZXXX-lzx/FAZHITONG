<template>
  <div class="regulation-library">
    <section class="library-hero">
      <div class="hero-inner">
        <div class="hero-intro">
          <el-button v-if="returnToCases" size="small" @click="router.push(returnToCases)">返回案例列表</el-button>
          <h1>法律法规库</h1>
          <p>按法规名称、条号或正文检索，点击条文可直接阅读。</p>
          <router-link style="color:inherit;text-decoration:underline" to="/law-timeline">法律时光机 · 查指定日期版本 →</router-link>　
          <router-link style="color:inherit;text-decoration:underline" to="/studio?tab=laws">关注更新 →</router-link>
          <SearchReport />
          <LibraryFreshness group="laws" />
        </div>
        <div class="hero-search">
          <el-input v-model="keyword" size="large" aria-label="检索法律法规"
            placeholder="法规、条号或机关，如 机关：邯郸 排水"
            clearable @clear="applySearch" @keyup.enter="applySearch">
            <template #append>
              <el-button type="primary" @click="applySearch">检索</el-button>
            </template>
          </el-input>
          <div class="quick-laws">
            <button type="button" v-for="name in suggestedLaws" :key="name"
              @click="applySavedSearch({ keyword: name })">{{ name }}</button>
          </div>
        </div>
      </div>
    </section>

    <section class="library-body">
      <SavedSearches kind="regulations" :filters="appliedFilters" :fields="searchFields" @apply="applySavedSearch" />
      <div class="category-tabs" role="group" aria-label="法规分类">
        <button type="button" v-for="(c, i) in categoryTabs" :key="c.value" class="cat-tab"
          :class="{ active: lawType === c.value }" :aria-pressed="lawType === c.value" @click="onCategory(c.value)">
          {{ c.label }} <span>{{ (i ? stats[i - 1]?.count : libraryTotal) ?? '—' }}</span>
        </button>
      </div>
      <div class="edition-options">
        <div role="group" aria-label="版本筛选">
          <button v-for="item in editionFilters" :key="item.value" type="button"
            :aria-pressed="editionFilter === item.value" @click="setEdition(item.value)">{{ item.name }}</button>
        </div>
        <el-checkbox v-model="titleOnly" @change="applySearch">只在法规标题中搜索关键词</el-checkbox>
      </div>
      <div v-if="appliedFilters.keyword || appliedFilters.lawType || appliedFilters.edition || appliedFilters.titleOnly" class="result-info" role="status">
        <span>{{ [appliedFilters.lawType, appliedFilters.keyword, editionFilter && editionFilters.find(e => e.value === editionFilter)?.name, titleOnly && '仅标题'].filter(Boolean).join(' · ') }}</span>
        <span v-if="!loadError">{{ loading ? '检索中…' : '找到 ' + total + ' 份资料' }}</span>
        <el-button link type="primary" @click="applySavedSearch({})">清除筛选</el-button>
      </div>

      <div v-loading="loading" class="result-area">
        <el-empty v-if="loadError" description="法规加载失败，请检查连接后重试">
          <el-button type="primary" plain @click="retryList">重新加载</el-button>
        </el-empty>
        <el-empty v-else-if="!loading && list.length === 0"
          :description="appliedFilters.keyword || appliedFilters.lawType || appliedFilters.edition || appliedFilters.titleOnly ? '没有找到匹配的法规，请调整检索条件' : '暂未收录法规，请联系管理员导入资料'">
          <div v-if="interpretationSearch" class="related-interpretation">
            <p>法律和司法解释分别编号。若要查司法解释，可换用下方名称。</p>
            <el-button type="primary" plain @click="tryInterpretation">查找{{ interpretationSearch }}</el-button>
          </div>
        </el-empty>
        <div class="law-grid" v-else>
          <article v-for="law in list" :key="law.id" class="law-card" @click="openDetail(law)">
            <div class="law-card-top">
              <span class="law-type" :class="'t-' + typeClass(law.lawType)">{{ law.lawType || '类型未标注' }}</span>
              <el-tag size="small" :type="edition(law).type">{{ edition(law).text }}</el-tag>
            </div>
            <h3 class="law-title"><button type="button" :title="law.title">{{ law.title }}</button></h3>
            <p class="law-desc">{{ law.content || '暂无简介' }}</p>
            <div v-if="law.matchArticles && law.matchArticles.length" class="hit-block">
              <button v-for="(m, i) in law.matchArticles" :key="'m' + i" type="button" class="hit-item"
                @click.stop="openDetail(law, m.articleNo)" :aria-label="'阅读' + law.title + m.articleNo">
                <span class="hit-no">{{ m.articleNo }}</span>
                <span class="hit-text" v-html="snippetMark(m.content)"></span>
              </button>
            </div>
            <div class="law-meta">
              <button v-if="law.issuingAuthority && !/\s/.test(law.issuingAuthority)" type="button" class="issuer-filter"
                title="查找该机关发布的资料" @click.stop="applySavedSearch({ keyword: '机关：' + law.issuingAuthority })"
                @keydown.stop>{{ law.issuingAuthority }}</button>
              <span v-else>{{ law.issuingAuthority || '—' }}</span>
              <span>{{ law.publishDate || '—' }}</span>
              <span class="law-articles">{{ law.articleCount ? law.articleCount + ' 条' : law.status === '条约索引' ? '条约索引' : '正文' }}</span>
            </div>
          </article>
        </div>

        <el-pagination
          v-if="total > size"
          background
          :layout="mobile ? 'prev, pager, next' : 'prev, pager, next, total'" :pager-count="mobile ? 5 : 7"
          :total="total"
          :page-size="size"
          :current-page="page"
          @current-change="onPageChange"
          style="margin-top: 24px; justify-content: center"
        />
      </div>
    </section>

    <!-- 法规详情：目录式条文浏览 -->
    <el-dialog v-model="detailOpen" :title="detail?.title" :width="mobile ? '94%' : '860px'" top="4vh" destroy-on-close @close="closeDetail">
      <template v-if="detail">
        <div class="detail-meta">
          <el-button v-if="detail.id" type="primary" plain size="small" @click="research.open('REGULATION', detail.id, detail.title)">保存法规或批注</el-button>
          <el-tag size="small" :type="'primary'">{{ detail.lawType || '类型未标注' }}</el-tag>
          <span>{{ detail.issuingAuthority || '机关未标注' }}</span>
          <span>{{ detail.status === '条约索引' ? '通过' : '发布' }} {{ detail.publishDate || '—' }}</span>
          <span>{{ detail.status === '条约索引' ? '对我国生效' : detail.lawType === '国际条约' ? '国际生效' : '施行' }} {{ detail.effectiveDate || '—' }}</span>
          <el-tag size="small" :type="edition(detail).type">{{ edition(detail).text }}</el-tag>
        </div>
        <div class="source-note">
          <template v-if="detailSource">
            <a :href="detailSource.href" target="_blank" rel="noopener noreferrer">查看来源原文（{{ detailSource.host }}）</a>
            <p v-if="detail.status === '条约索引'">本条收录外交部条约目录信息。点击上方链接，在官方页面选择“中文本”预览原件。</p>
            <p v-else-if="detail.editionLabel === '历史版本'">历史版本仅供了解当时的规定。请结合案涉日期，核对官方原文和效力状态。</p>
            <p v-else-if="detail.editionLabel === '尚未施行'">此版本的施行日期尚未到，请核对适用时间。</p>
            <p v-else>收录文本仅供检索。请对照原文核实版本、效力及适用时间。</p>
          </template>
          <template v-else>此记录未附来源链接，使用前请核对官方原文和效力状态。</template>
        </div>
        <router-link :to="{path:'/law-timeline',query:{id:detail.id}}">查看版本时间线与效力核验 →</router-link>
        <EditionCompare v-if="!detailLoading && detail.editions?.length > 1" :key="detail.id" :law="detail" @read="openById" />
        <el-alert v-if="detailError" :title="detailError" type="error" :closable="false" show-icon />
        <el-alert v-if="referenceNotice" :title="referenceNotice" type="warning" :closable="false" show-icon />
        <TextFinder v-if="detail.content && !detailLoading && !allArticles.length" :key="detail.id" :text="detail.content" />
        <p v-else-if="detail.content && !detailLoading && !detail.content.startsWith('第一条')" class="detail-summary">{{ detail.content }}</p>

        <div v-if="allArticles.length || detailLoading" class="article-toolbar">
          <span class="toolbar-title">条文目录 <small v-if="!detailLoading">{{ filteredArticles.length }} 条</small></span>
          <el-input v-model="articleKeyword" placeholder="条号、577-580、585 或正文" aria-label="在本法规内搜索条文" clearable size="small" />
        </div>

        <ArticleExcerpt v-if="allArticles.length" v-model="excerptIds" :law="detail"
          :articles="allArticles" :matches="filteredArticles" />
        <div v-if="detailLoading" class="article-tip">条文加载中…</div>
        <div v-else-if="!detailError && filteredArticles.length === 0 && (allArticles.length || !detail.content)" class="article-tip">{{ allArticles.length ? '未找到匹配条文，请检查关键词、条号和区间顺序。查找正文中的引用可输入“正文：第十条”' : '暂未录入全文条文' }}</div>
        <div v-else class="article-jump">
          <button
            v-for="(a, i) in filteredArticles"
            :key="a.id"
            class="jump-chip"
            :class="{ active: i === activeIdx }"
            @click="activateById(a.id)"
          >{{ a.articleNo }}</button>
        </div>

        <div class="article-list">
          <div v-for="a in filteredArticles" :id="'art-' + a.id" :key="a.id" :class="highlightClass(a)">
            <div class="article-no">
              <label v-if="a.id" class="excerpt-choice"><input type="checkbox" v-model="excerptIds" :value="a.id"
                :aria-label="'选取' + a.articleNo" />{{ a.articleNo }}</label>
              <span v-else>{{ a.articleNo }}</span>
              <button v-if="a.articleNo" type="button" class="article-save citation-link" :aria-label="'查找引用' + a.articleNo + '的案例'"
                @click="findCases(a)">查看引用案例 ↗</button>
              <button v-if="a.id" type="button" class="article-save" :aria-label="'保存条文 ' + a.articleNo"
                @click="research.open('ARTICLE', a.id, detail.title + ' · ' + a.articleNo)">保存条文</button>
            </div>
            <div class="article-body" v-html="highlightText(a.content)"></div>
          </div>
        </div>

        <div v-if="filteredArticles.length" class="article-nav">
          <button class="nav-btn" :disabled="activeIdx <= 0" @click="goArticle(activeIdx - 1)">‹ 上一条</button>
          <span class="nav-pos">{{ activeIdx >= 0 ? activeIdx + 1 : '–' }} / {{ filteredArticles.length }}</span>
          <button class="nav-btn" :disabled="activeIdx >= filteredArticles.length - 1" @click="goArticle(activeIdx + 1)">{{ activeIdx < 0 ? '从首条开始' : '下一条' }} ›</button>
        </div>
      </template>
    </el-dialog>
    <ResearchEditor ref="research" />
  </div>
</template>

<script setup>
import SearchReport from '@/components/SearchReport.vue'
import ArticleExcerpt from './ArticleExcerpt.vue'
import TextFinder from '../research/TextFinder.vue'
import { ref, computed, onMounted, nextTick, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { regulationApi } from '@/api'
import { highlight } from '@/utils/highlight'
import { useMobile } from '@/utils/device'
import { regulationStatus, regulationSource, findReferencedArticle, articleSelection, articleKey } from '@/utils/regulation'
import { readSearchState, searchQuery, caseSearchReturnPath } from '@/utils/searchQuery'
import LibraryFreshness from '@/components/LibraryFreshness.vue'
import EditionCompare from './EditionCompare.vue'
import SavedSearches from '@/components/SavedSearches.vue'
import ResearchEditor from '@/views/c/research/ResearchEditor.vue'

const research = ref(null)

const route = useRoute()
const router = useRouter()
const returnToCases = computed(() => caseSearchReturnPath(route.query.fromCase))
const searchFields = { keyword: null, edition: ['recent', 'history'], titleOnly: ['true'], lawType: ['法律', '行政法规', '司法解释', '部门规章', '地方性法规', '国际条约'] }
const mobile = useMobile()

const categoryTabs = [
  { label: '全部', value: '' },
  { label: '法律', value: '法律' },
  { label: '行政法规', value: '行政法规' },
  { label: '司法解释', value: '司法解释' },
  { label: '部门规章', value: '部门规章' },
  { label: '地方性法规', value: '地方性法规' },
  { label: '国际条约', value: '国际条约' },
]

const keyword = ref('')
const lawType = ref('')
const editionFilter = ref('')
const titleOnly = ref(false)
const editionFilters = [
  { name: '全部版本', value: '' },
  { name: '隐藏历史及效力变更', value: 'recent' },
  { name: '历史及效力变更', value: 'history' },
]
const list = ref([])
const total = ref(0)
const page = ref(1)
const size = ref(9)
const loading = ref(false)
const loadError = ref(false)
const suggestedLaws = ['民法典', '公司法', '劳动合同法', '工伤保险条例', '民法典第577条']
const appliedFilters = ref({})
const interpretationSearch = computed(() => {
  const { keyword = '', lawType } = appliedFilters.value
  if (lawType && lawType !== '法律' && lawType !== '司法解释') return ''
  const match = keyword.normalize('NFKC').match(/^《?(?:中华人民共和国)?(刑事诉讼法|民事诉讼法|行政诉讼法|[刑民行]诉法)》?\s*第?\s*([0-9零〇一二两三四五六七八九十百千]{1,8})条(?:之([0-9零〇一二两三四五六七八九十百千]{1,5}))?$/)
  if (!match) return ''
  const suffix = match[3] ? '之' + match[3] : ''
  return match[1][0] + '诉法解释第' + match[2] + '条' + suffix
})
function tryInterpretation() {
  return applySavedSearch({ ...appliedFilters.value, keyword: interpretationSearch.value, lawType: '司法解释' })
}
let searchVersion = 0

/** 当前检索关键词集合（空格/顿号/逗号分隔），用于高亮与片段截取 */
const activeTerms = computed(() =>
  (appliedFilters.value.keyword || '').split(/[\s,，、;；]+/).filter(Boolean)
)

const stats = ref(searchFields.lawType.map(label => ({ label, count: null })))
const libraryTotal = computed(() => stats.value.every(s => s.count !== null)
  ? stats.value.reduce((n, s) => n + s.count, 0) : null)

async function fetchCounts() {
  await Promise.all(stats.value.map(async item => {
    try {
      const r = await regulationApi.search({ lawType: item.label, page: 1, size: 1 })
      item.count = Number.isFinite(r.total) && r.total >= 0 ? r.total : null
    } catch { item.count = null }
  }))
}

function retryList() {
  fetchCounts()
  return load()
}

function typeClass(t) {
  if (t === '司法解释') return 'jieshi'
  if (t === '行政法规') return 'xingzheng'
  if (t === '部门规章' || t === '地方性法规') return 'guizhang'
  return 'falu'
}

function onCategory(v) {
  lawType.value = v
  return applySearch()
}

function setEdition(value) {
  editionFilter.value = value
  return applySearch()
}

function applySearch() {
  page.value = 1
  appliedFilters.value = {
    keyword: keyword.value.trim() || undefined, lawType: lawType.value || undefined,
    ...(editionFilter.value ? { edition: editionFilter.value } : {}),
    ...(titleOnly.value ? { titleOnly: 'true' } : {}),
  }
  return load()
}

function applySavedSearch(filters) {
  keyword.value = filters.keyword || ''
  lawType.value = filters.lawType || ''
  editionFilter.value = filters.edition || ''
  titleOnly.value = filters.titleOnly === 'true'
  return applySearch()
}

function onPageChange(p) {
  page.value = p
  return load()
}

async function load(syncUrl = true) {
  const version = ++searchVersion
  if (syncUrl) syncSearchQuery()
  loading.value = true
  loadError.value = false
  try {
    const data = await regulationApi.search({
      ...appliedFilters.value,
      page: page.value,
      size: size.value,
    })
    if (version !== searchVersion) return
    const lastPage = Math.max(1, Math.ceil((data.total || 0) / size.value))
    if (page.value > lastPage) {
      page.value = lastPage
      if (data.total > 0) return load()
      syncSearchQuery()
    }
    // 后端已一次返回 articleCount 与命中条文片段，无需逐卡请求
    list.value = (data.list || []).map(d => ({ ...d, articleCount: d.articleCount || d.articles?.length || 0, matchArticles: d.matchArticles || [] }))
    total.value = data.total || 0
  } catch {
    if (version !== searchVersion) return
    list.value = []
    total.value = 0
    loadError.value = true
  } finally {
    if (version === searchVersion) loading.value = false
  }
}

/** 命中条文片段：按首个关键词截取上下文窗口，两端省略 */
function snippetMark(content) {
  if (!content) return ''
  const t = content.replace(/\s+/g, ' ').trim()
  const term = activeTerms.value[0]
  if (term) {
    const idx = t.indexOf(term)
    if (idx >= 0) {
      const before = Math.max(0, idx - 24)
      const after = Math.min(t.length, idx + term.length + 44)
      return (before > 0 ? '…' : '') + highlight(t.slice(before, after), [term]) + (after < t.length ? '…' : '')
    }
  }
  return highlight(t.slice(0, 60)) + (t.length > 60 ? '…' : '')
}

const bodyQuery = computed(() => articleKeyword.value.trim().match(/^正文[:：](.*)$/)?.[1].trim())
function highlightText(content) {
  const term = bodyQuery.value ?? articleKeyword.value.trim()
  return highlight(content, term ? [term] : activeTerms.value)
}

// ---------- 详情 ----------
const detailOpen = ref(false)
const detail = ref(null)
function edition(law) {
  if (law.editionLabel) return { text: law.editionLabel, type: 'warning' }
  return regulationStatus(law.status)
}
const detailSource = computed(() => regulationSource(detail.value?.sourceUrl))
const excerptIds = ref(new Set())
const allArticles = ref([])
const articleKeyword = ref('')
const highlightedId = ref(null)
const detailLoading = ref(false)
const detailError = ref('')
const referenceNotice = ref('')
let detailVersion = 0
const filteredArticles = computed(() => {
  const k = articleKeyword.value.trim()
  if (!k) return allArticles.value
  if (bodyQuery.value !== undefined) {
    return bodyQuery.value ? allArticles.value.filter(a => a.content?.includes(bodyQuery.value)) : []
  }
  const selection = articleSelection(allArticles.value, k)
  if (selection) return selection
  const exact = findReferencedArticle(allArticles.value, k)
  if (exact) return [exact]
  // A missing or ambiguous reference must never select provisions that merely cite it.
  if (articleKey(k) && /条|^第|^[0-9０-９]+$/.test(k)) return []
  return allArticles.value.filter(a => (a.articleNo || '').includes(k) || (a.content || '').includes(k))
})

async function openDetail(law, articleNo = '') {
  const version = ++detailVersion
  detail.value = law
  excerptIds.value = new Set()
  allArticles.value = []
  articleKeyword.value = ''
  highlightedId.value = null
  activeIdx.value = -1
  detailError.value = ''
  referenceNotice.value = ''
  detailLoading.value = true
  detailOpen.value = true
  try {
    const data = await regulationApi.getDetail(law.id)
    if (version !== detailVersion) return
    if (!data) {
      detailError.value = '未找到该法规详情，请返回列表重试'
      return
    }
    detail.value = data
    allArticles.value = Array.isArray(data.articles) ? data.articles : []
    if (articleNo) {
      const hit = findReferencedArticle(allArticles.value, articleNo)
      if (hit) scrollToArticle(hit.id)
      else referenceNotice.value = '未能唯一定位所引条文，请在条文目录中核对'
    } else {
      const k = appliedFilters.value.keyword || ''
      // A name search opens at the start. A numbered search jumps to the matched provision.
      if (k && !data.title?.includes(k.replace(/^《|》$/g, ''))) {
        const firstNo = law.matchArticles?.[0]?.articleNo
        const hit = firstNo ? findReferencedArticle(allArticles.value, firstNo)
          : allArticles.value.find(a => (a.content || '').includes(k))
        if (hit) scrollToArticle(hit.id)
      }
    }
  } catch {
    if (version !== detailVersion) return
    detailError.value = '法规详情加载失败，请关闭后重试'
  } finally {
    if (version === detailVersion) detailLoading.value = false
  }
}

function closeDetail() {
  excerptIds.value = new Set()
  detailVersion++
  detailLoading.value = false
}

function highlightClass(a) {
  return a.id === highlightedId.value ? 'article-item highlight' : 'article-item'
}

// ---------- 相邻条文翻页 ----------
const activeIdx = ref(-1)

/** 点击"条文目录"chips 或由高亮定位触发：按 id 找到其在过滤列表中的位置 */
function activateById(id) {
  const i = filteredArticles.value.findIndex(a => a.id === id)
  if (i >= 0) {
    activeIdx.value = i
    scrollToArticle(id)
  }
}

/** 上一条 / 下一条 */
function goArticle(idx) {
  if (idx < 0 || idx >= filteredArticles.value.length) return
  activeIdx.value = idx
  scrollToArticle(filteredArticles.value[idx].id)
}

/** 打开详情后跟随当前高亮条文同步激活状态 */
function syncActive() {
  activeIdx.value = highlightedId.value
    ? filteredArticles.value.findIndex(a => a.id === highlightedId.value)
    : -1
}

function scrollToArticle(id) {
  highlightedId.value = id
  syncActive()
  const version = detailVersion
  nextTick(() => {
    if (version !== detailVersion) return
    const el = document.getElementById('art-' + id)
    if (el?.parentElement) el.parentElement.scrollTop = el.offsetTop
    el?.scrollIntoView({ block: 'nearest' })
    const chip = document.querySelector?.('.article-jump .jump-chip.active')
    if (chip?.parentElement) chip.parentElement.scrollTop = chip.offsetTop - 6
  })
}

// 在本法规内搜索过滤条文后，按高亮 id 重算当前翻页位置
watch(filteredArticles, () => {
  if (articleKeyword.value.trim() && filteredArticles.value.length === 1) {
    scrollToArticle(filteredArticles.value[0].id)
  } else if (highlightedId.value) syncActive()
})

/** 由案例模块跳转而来：按 id 打开法规详情并定位到指定条文 */
function findCases(article) {
  const law = detail.value
  if (!law?.id || !law.title || !article?.articleNo) return
  const query = { ...searchQuery(appliedFilters.value, page.value, searchFields), law: String(law.id), article: article.articleNo }
  const fromLaw = router.resolve({ path: '/regulations', query }).fullPath
  return router.push({ path: '/cases', query: { lawArticle: '《' + law.title + '》' + article.articleNo, fromLaw } })
}

function openById(id, articleNo) {
  return openDetail({ id, title: '法规详情' }, articleNo)
}

function syncSearchQuery() {
  const query = searchQuery(appliedFilters.value, page.value, searchFields)
  const state = readSearchState(route.query, searchFields)
  if (JSON.stringify(query) !== JSON.stringify(searchQuery(state.filters, state.page, searchFields))) {
    // Keep a reference opened from a case while updating the list's search state.
    if (route.query.law) query.law = route.query.law
    if (route.query.article) query.article = route.query.article
    if (returnToCases.value) query.fromCase = returnToCases.value
    router.replace({ query }).catch(() => {})
  }
}

function restoreSearchQuery() {
  const state = readSearchState(route.query, searchFields)
  const current = searchQuery(appliedFilters.value, page.value, searchFields)
  if (JSON.stringify(current) === JSON.stringify(searchQuery(state.filters, state.page, searchFields))) return false
  appliedFilters.value = state.filters
  page.value = state.page
  keyword.value = state.filters.keyword || ''
  lawType.value = state.filters.lawType || ''
  editionFilter.value = state.filters.edition || ''
  titleOnly.value = state.filters.titleOnly === 'true'
  return true
}

watch(() => route.query, () => {
  if (restoreSearchQuery()) return load(false)
})

onMounted(() => {
  restoreSearchQuery()
  load(false)
  fetchCounts()
  const lawId = Number(route.query.law)
  if (lawId) {
    openById(lawId, route.query.article)
  }
})
</script>

<style scoped>
.related-interpretation { padding:0 12px; line-height:1.6; color:#536966; }
.related-interpretation p { margin:0 0 12px; }
.related-interpretation .el-button { white-space:normal; height:auto; min-height:40px; }
.issuer-filter { padding:0; border:none; background:none; font:inherit; color:var(--green); cursor:pointer; text-align:left }
.issuer-filter:hover { text-decoration:underline }
.edition-options, .edition-options > div { display: flex; gap: 6px; align-items: center; flex-wrap: wrap; }
.edition-options { justify-content: space-between; margin: 0 0 12px; }
.edition-options button { border: 1px solid #dbe8e4; border-radius: 7px; color: #46655f; background: #fff; padding: 7px 12px; cursor: pointer; font-size: 13px; }
.edition-options button[aria-pressed=true] { border-color: #8bc6b8; background: #e9f6f2; color: #086450; font-weight: 650; }
.article-no .article-save.citation-link { font-weight: 600; }
@media (max-width: 650px) {
  .edition-options button { padding: 7px 6px; font-size: 12px; }
  .edition-options > div { gap: 5px; }
  .article-no { flex-wrap: wrap; gap: 3px 6px; }
}
.regulation-library { min-height: calc(100vh - 64px); }
.library-hero { background: linear-gradient(112deg, var(--deep), #076e60); color: #fff; }
.hero-inner { max-width: 1200px; margin: 0 auto; display: grid; gap: 28px; grid-template-columns: 4fr 6fr; align-items: center; padding: 36px 20px; }
.hero-inner h1 { font-size: 30px; line-height: 1.3; margin: 0 0 8px; }
.hero-intro > button { margin-bottom: 12px; }
.hero-inner p { opacity: .93; margin: 0; font-size: 14px; }
.hero-search { min-width: 0; }
.hero-search :deep(.el-input__wrapper) { border-radius: 8px 0 0 8px; }
.hero-search :deep(.el-input-group__append) { color: var(--green); background: #edf7f4; font-weight: 600; border-radius: 0 8px 8px 0; }
.quick-laws { display: flex; flex-wrap: wrap; align-items: center; gap: 5px 18px; margin-top: 10px; }
.quick-laws button { background: none; border: 0; color: #ecfffa; padding: 2px 0; font-size: 13px; cursor: pointer; }
.quick-laws button:hover { text-decoration: underline; }
.library-body { max-width: 1200px; margin: 0 auto; padding: 8px 20px 32px; }
.category-tabs { display: flex; gap: 10px; flex-wrap: wrap; margin-bottom: 18px; }
.cat-tab { padding: 8px 14px; border-radius: 18px; background: #fff; border: 1px solid #d8e4e0; color: #445753; cursor: pointer; font-size: 14px; transition: all .2s; }
.cat-tab span { margin-left: 4px; font-size: 12px; opacity: .88; font-variant-numeric: tabular-nums; }
.result-info { display: flex; flex-wrap: wrap; gap: 6px 18px; align-items: center; color: #526864; margin-bottom: 14px; font-size: 14px; overflow-wrap: anywhere; }
.result-info span:first-child { font-weight: 600; color: var(--deep); }
.cat-tab:hover { border-color: var(--green); color: var(--green); }
.cat-tab.active { background: var(--green); border-color: var(--green); color: #fff; }

.result-area { min-height: 300px; }
.law-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 18px; }
.law-card { min-width: 0; overflow-wrap: anywhere; background: #fff; border: 1px solid #eef0f4; border-radius: 12px; padding: 18px; cursor: pointer; transition: all .2s; display: flex; flex-direction: column; }
.law-card:hover, .law-card:focus-within { transform: translateY(-3px); box-shadow: 0 8px 20px rgba(26,86,219,.12); border-color: #c5dfd7; }
.law-card-top { display: flex; align-items: center; justify-content: space-between; margin-bottom: 10px; }
.law-type { font-size: 12px; padding: 3px 10px; border-radius: 12px; }
.t-falu { background: #e1f2ed; color: var(--green); }
.t-xingzheng { background: #e0f4f1; color: #0d8a7c; }
.t-jieshi { background: #f1e9fe; color: #7c3aed; }
.t-guizhang { background: #fdf1dd; color: #b45309; }
.law-title button, .hit-item, .article-save { border: 0; background: transparent; color: inherit; font: inherit; cursor: pointer; padding: 0; text-align: left; }
.law-title { font-size: 16px; margin: 0 0 8px; color: var(--deep); line-height: 1.4; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
.law-desc { font-size: 13px; color: #586b68; margin: 0 0 14px; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; line-height: 1.6; height: 42px; overflow: hidden; }
.hit-block { background: #fff8e9; border: 1px solid #f3dfae; border-radius: 8px; padding: 8px 10px; margin-bottom: 12px; }
.hit-item:hover { text-decoration: underline; }
.hit-item { width: 100%; display: flex; gap: 8px; font-size: 12.5px; color: #7a5c1e; line-height: 1.6; }
.hit-item + .hit-item { margin-top: 6px; }
.hit-no { flex: none; font-weight: 700; color: #b45309; }
.hit-text { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow: hidden; }
.hit-text :deep(mark.kw), .article-body :deep(mark.kw) { background: #ffe08a; color: #c2410c; padding: 0 1px; border-radius: 2px; font-weight: 600; }
.law-meta { margin-top: auto; display: flex; gap: 8px; align-items: flex-end; justify-content: space-between; color: #647573; font-size: 12px; border-top: 1px dashed #eef0f4; padding-top: 10px; }
.law-meta span:not(:first-child) { flex: none; }
.law-articles { color: var(--green); font-weight: 600; }

.detail-meta { display: flex; gap: 12px; align-items: center; flex-wrap: wrap; color: #666; font-size: 13px; margin-bottom: 10px; }
.detail-summary { white-space: pre-wrap; overflow-wrap: anywhere; background: var(--paper); border-left: 3px solid var(--green); padding: 12px 14px; border-radius: 6px; color: #444; line-height: 1.7; }
.source-note a { font-weight: 600; color: var(--green); text-decoration: underline; }
.source-note p { display: inline; margin: 0 0 0 8px; }
.source-note { padding: 10px 14px; background: #f6f7fb; color: #606266; font-size: 13px; line-height: 1.7; border-radius: 6px; }
.article-toolbar .el-input { width: min(230px, 56%); }
.toolbar-title small { font-weight: 400; }
.article-toolbar { display: flex; justify-content: space-between; align-items: center; margin: 16px 0 10px; }
.toolbar-title { font-weight: 700; color: var(--deep); }
.article-tip { color: #999; padding: 20px; text-align: center; }
.article-jump { position: relative; display: flex; flex-wrap: wrap; gap: 6px; max-height: 96px; overflow: auto; padding: 8px; background: #f6f7fb; border-radius: 8px; margin-bottom: 12px; }
.jump-chip { font-size: 12px; padding: 3px 8px; border: 1px solid #dbe2f3; border-radius: 12px; background: #fff; color: var(--green); cursor: pointer; }
.jump-chip:hover { background: var(--green); color: #fff; }
.jump-chip.active, .jump-chip.active:hover { background: #f5a623; border-color: #f5a623; color: #fff; font-weight: 700; }
.article-nav { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-top: 14px; padding-top: 12px; border-top: 1px dashed #e0e3eb; }
.nav-btn { padding: 7px 18px; border: 1px solid #c5dfd7; border-radius: 18px; background: #fff; color: var(--green); font-size: 13px; cursor: pointer; transition: all .2s; }
.nav-btn:hover:not(:disabled) { background: var(--green); color: #fff; }
.nav-btn:disabled { opacity: .4; cursor: not-allowed; }
.nav-pos { font-weight: 700; color: var(--deep); font-size: 14px; }
.article-list { position: relative; max-height: clamp(200px, 100vh - 446px, 55vh); overscroll-behavior: contain; overflow-y: auto; border-top: 1px solid #eee; }
.article-item { display: flex; gap: 14px; padding: 12px 2px; border-bottom: 1px solid #f0f0f0; }
.article-item.highlight { background: #fff8e9; border-radius: 8px; padding: 12px 8px; box-shadow: inset 3px 0 0 #f5a623; }
.article-item.highlight .article-body { color: #4a3a10; }
.article-no .article-save { display: block; margin-top: 6px; font-size: 12px; color: var(--green); font-weight: 400; }
.article-save:hover { text-decoration: underline; }
.excerpt-choice { display:inline-flex; align-items:center; gap:4px; cursor:pointer; }
.excerpt-choice input { margin:0; accent-color:var(--green); flex:none; }
.article-no { flex: none; font-weight: 700; color: var(--green); width: 142px; }
.article-body { overflow-wrap: anywhere; min-width: 0; line-height: 1.8; color: #333; white-space: pre-wrap; }

@media (max-width: 900px) {
  .law-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .hero-inner { gap: 16px; grid-template-columns: 1fr; padding: 24px 20px; }
}
@media (max-width: 560px) {
  .law-grid { grid-template-columns: minmax(0, 1fr); gap: 12px; }
  .hero-inner h1 { font-size: 25px; }
  .hero-inner, .library-body { padding-left: 14px; padding-right: 14px; }
  .hero-inner p { font-size: 13px; }
  .quick-laws { gap: 4px 11px; }
  .quick-laws button { font-size: 12px; }
  .hero-search :deep(.el-input__inner) { font-size: 13px; }
  .category-tabs { gap: 6px; }
  .hero-inner { gap: 12px; padding-top: 18px; padding-bottom: 16px; }
  .cat-tab { padding: 7px 9px; font-size: 13px; }
  .cat-tab span { margin-left: 1px; }
  .article-item { display: block; padding: 12px 6px; }
  .article-no { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; width: auto; margin-bottom: 6px; }
  .article-no .article-save { margin: 0; padding: 4px; }
  .article-jump { max-height: 78px; }
  .detail-meta { gap: 6px 10px; font-size: 12px; }
  .source-note { padding: 8px; font-size: 12px; }
  .article-list { max-height: 40vh; }
  .article-nav { gap: 4px; }
  .nav-btn { white-space: nowrap; padding: 6px 9px; }
  .nav-pos { font-size: 12px; }
}
</style>
