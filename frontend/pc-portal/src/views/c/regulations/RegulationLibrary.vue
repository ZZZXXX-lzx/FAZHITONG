<template>
  <div class="regulation-library">
    <!-- Hero -->
    <section class="library-hero">
      <div class="hero-inner">
        <el-button v-if="returnToCases" size="small" @click="router.push(returnToCases)">返回案例列表</el-button>
        <h1>法律法规库</h1>
        <p>检索已录入的法规与条文，支持案例关联定位</p>
        <div class="hero-search">
          <el-input
            v-model="keyword"
            size="large"
            placeholder="输入关键词，如：试用期、LPR、损害赔偿…"
            clearable
            @keyup.enter="applySearch"
          >
            <template #append>
              <el-button type="primary" @click="applySearch">检索</el-button>
            </template>
          </el-input>
        </div>
        <div class="hero-stats">
          <div v-for="s in stats" :key="s.label" class="stat-item">
            <span class="stat-num">{{ s.count ?? '—' }}</span>
            <span class="stat-label">{{ s.label }}</span>
          </div>
        </div>
      </div>
    </section>

    <!-- 分类导航 + 结果 -->
    <section class="library-body">
      <SavedSearches kind="regulations" :filters="appliedFilters" :fields="searchFields" @apply="applySavedSearch" />
      <div class="category-tabs">
        <span
          v-for="c in categoryTabs"
          :key="c.value"
          class="cat-tab"
          :class="{ active: lawType === c.value }"
          @click="onCategory(c.value)"
        >
          {{ c.label }}
        </span>
      </div>

      <div v-loading="loading" class="result-area">
        <el-empty v-if="!loading && list.length === 0" description="暂无相关法规，换个关键词试试" />
        <div class="law-grid" v-else>
          <div v-for="law in list" :key="law.id" class="law-card" @click="openDetail(law)">
            <div class="law-card-top">
              <span class="law-type" :class="'t-' + typeClass(law.lawType)">{{ law.lawType || '类型未标注' }}</span>
              <el-tag size="small" :type="regulationStatus(law.status).type">{{ regulationStatus(law.status).text }}</el-tag>
            </div>
            <h3 class="law-title">{{ law.title }}</h3>
            <p class="law-desc">{{ law.content || '暂无简介' }}</p>
            <div v-if="law.matchArticles && law.matchArticles.length" class="hit-block">
              <div v-for="(m, i) in law.matchArticles" :key="'m' + i" class="hit-item">
                <span class="hit-no">{{ m.articleNo }}</span>
                <span class="hit-text" v-html="snippetMark(m.content)"></span>
              </div>
            </div>
            <div class="law-meta">
              <span>{{ law.issuingAuthority || '—' }}</span>
              <span>{{ law.publishDate || '—' }}</span>
              <span class="law-articles">{{ law.articleCount || 0 }} 条条文</span>
            </div>
          </div>
        </div>

        <el-pagination
          v-if="total > size"
          background
          layout="prev, pager, next, total"
          :total="total"
          :page-size="size"
          :current-page="page"
          @current-change="onPageChange"
          style="margin-top: 24px; justify-content: center"
        />
      </div>
    </section>

    <!-- 法规详情：目录式条文浏览 -->
    <el-dialog v-model="detailOpen" :title="detail?.title" :width="mobile ? '94%' : '860px'" top="5vh" destroy-on-close @close="closeDetail">
      <template v-if="detail">
        <div class="detail-meta">
          <el-button v-if="detail.id" type="primary" plain size="small" @click="research.open('REGULATION', detail.id, detail.title)">保存法规或批注</el-button>
          <el-tag size="small" :type="'primary'">{{ detail.lawType || '类型未标注' }}</el-tag>
          <span>发布机关：{{ detail.issuingAuthority || '未标注' }}</span>
          <span>发布 {{ detail.publishDate || '—' }}</span>
          <span>施行 {{ detail.effectiveDate || '—' }}</span>
          <el-tag size="small" :type="regulationStatus(detail.status).type">已录入状态：{{ regulationStatus(detail.status).text }}</el-tag>
        </div>
        <div class="source-note">
          <template v-if="detailSource">
            <a :href="detailSource.href" target="_blank" rel="noopener noreferrer">查看来源原文（{{ detailSource.host }}）</a>
            <p>链接由管理员录入，尚未自动核验真实性及版本；请结合原文核对效力状态。</p>
          </template>
          <template v-else>当前记录未提供可用的原文链接；发布机关和效力状态为已录入信息，使用前请核对官方原文。</template>
        </div>
        <el-alert v-if="detailError" :title="detailError" type="error" :closable="false" show-icon />
        <el-alert v-if="referenceNotice" :title="referenceNotice" type="warning" :closable="false" show-icon />
        <p v-if="detail.content" class="detail-summary">{{ detail.content }}</p>

        <div class="article-toolbar">
          <span class="toolbar-title">条文目录</span>
          <el-input v-model="articleKeyword" placeholder="在本法规内搜索条文" clearable size="small" style="width: 220px" />
        </div>

        <div v-if="detailLoading" class="article-tip">条文加载中…</div>
        <div v-else-if="!detailError && filteredArticles.length === 0" class="article-tip">{{ allArticles.length ? '未找到匹配条文，请调整关键词' : '暂未录入全文条文' }}</div>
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
              {{ a.articleNo }}
              <el-button v-if="a.id" link type="primary" size="small" :aria-label="'保存条文 ' + a.articleNo"
                @click="research.open('ARTICLE', a.id, detail.title + ' · ' + a.articleNo)">保存条文</el-button>
            </div>
            <div class="article-body" v-html="highlightText(a.content)"></div>
          </div>
        </div>

        <div v-if="filteredArticles.length" class="article-nav">
          <button class="nav-btn" :disabled="activeIdx <= 0" @click="goArticle(activeIdx - 1)">‹ 上一条</button>
          <span class="nav-pos">{{ activeIdx >= 0 ? activeIdx + 1 : '–' }} / {{ filteredArticles.length }}</span>
          <button class="nav-btn" :disabled="activeIdx < 0 || activeIdx >= filteredArticles.length - 1" @click="goArticle(activeIdx + 1)">下一条 ›</button>
        </div>
      </template>
    </el-dialog>
    <ResearchEditor ref="research" />
  </div>
</template>

<script setup>
import { ref, computed, onMounted, nextTick, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import { regulationApi } from '@/api'
import { highlight } from '@/utils/highlight'
import { useMobile } from '@/utils/device'
import { regulationStatus, regulationSource, findReferencedArticle } from '@/utils/regulation'
import { readSearchState, searchQuery, caseSearchReturnPath } from '@/utils/searchQuery'
import SavedSearches from '@/components/SavedSearches.vue'
import ResearchEditor from '@/views/c/research/ResearchEditor.vue'

const research = ref(null)

const route = useRoute()
const router = useRouter()
const returnToCases = computed(() => caseSearchReturnPath(route.query.fromCase))
const searchFields = { keyword: null, lawType: ['法律', '行政法规', '司法解释', '部门规章', '地方性法规', '国际条约'] }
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
const list = ref([])
const total = ref(0)
const page = ref(1)
const size = ref(9)
const loading = ref(false)
const appliedFilters = ref({})
let searchVersion = 0

/** 当前检索关键词集合（空格/顿号/逗号分隔），用于高亮与片段截取 */
const activeTerms = computed(() =>
  (appliedFilters.value.keyword || '').split(/[\s,，、;；]+/).filter(Boolean)
)

const stats = ref([
  { label: '法律', count: null },
  { label: '行政法规', count: null },
  { label: '司法解释', count: null },
  { label: '部门规章', count: null },
  { label: '地方性法规', count: null },
])
const statTypes = ['法律', '行政法规', '司法解释', '部门规章', '地方性法规']

async function fetchCounts() {
  for (let i = 0; i < statTypes.length; i++) {
    try {
      const r = await regulationApi.search({ lawType: statTypes[i], page: 1, size: 1 })
      stats.value[i].count = Number.isFinite(r.total) && r.total >= 0 ? r.total : null
    } catch { /* ignore */ }
  }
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

function applySearch() {
  page.value = 1
  appliedFilters.value = { keyword: keyword.value.trim() || undefined, lawType: lawType.value || undefined }
  return load()
}

function applySavedSearch(filters) {
  keyword.value = filters.keyword || ''
  lawType.value = filters.lawType || ''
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
    ElMessage.error('加载法规失败，请稍后重试')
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

function highlightText(content) {
  return highlight(content, activeTerms.value)
}

// ---------- 详情 ----------
const detailOpen = ref(false)
const detail = ref(null)
const detailSource = computed(() => regulationSource(detail.value?.sourceUrl))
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
  return allArticles.value.filter(a => (a.articleNo || '').includes(k) || (a.content || '').includes(k))
})

async function openDetail(law, articleNo = '') {
  const version = ++detailVersion
  detail.value = law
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
      const hit = k && allArticles.value.find(a => (a.content || '').includes(k))
      if (hit) scrollToArticle(hit.id)
    }
  } catch {
    if (version !== detailVersion) return
    detailError.value = '法规详情加载失败，请关闭后重试'
  } finally {
    if (version === detailVersion) detailLoading.value = false
  }
}

function closeDetail() {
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
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' })
  })
}

// 在本法规内搜索过滤条文后，按高亮 id 重算当前翻页位置
watch(filteredArticles, () => {
  if (highlightedId.value) syncActive()
})

/** 由案例模块跳转而来：按 id 打开法规详情并定位到指定条文 */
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
.regulation-library { min-height: calc(100vh - 64px); }
.library-hero { background: linear-gradient(135deg, var(--deep) 0%, var(--green) 60%, #3b7dff 100%); color: #fff; padding: 56px 20px 44px; }
.hero-inner { max-width: 1000px; margin: 0 auto; text-align: center; }
.hero-inner h1 { font-size: 34px; margin: 0 0 8px; }
.hero-inner p { opacity: .9; margin: 0 0 28px; font-size: 15px; }
.hero-search { max-width: 560px; margin: 0 auto; }
.hero-search :deep(.el-input__wrapper) { border-radius: 24px 0 0 24px; }
.hero-search :deep(.el-input-group__append) { border-radius: 0 24px 24px 0; }
.hero-stats { display: flex; justify-content: center; gap: 40px; margin-top: 34px; flex-wrap: wrap; }
.stat-num { display: block; font-size: 26px; font-weight: 700; }
.stat-label { display: block; opacity: .85; font-size: 13px; margin-top: 4px; }

.library-body { max-width: 1200px; margin: 0 auto; padding: 28px 20px; }
.category-tabs { display: flex; gap: 10px; flex-wrap: wrap; margin-bottom: 20px; }
.cat-tab { padding: 8px 18px; border-radius: 20px; background: #fff; border: 1px solid #e4e7ed; color: #555; cursor: pointer; font-size: 14px; transition: all .2s; }
.cat-tab:hover { border-color: var(--green); color: var(--green); }
.cat-tab.active { background: var(--green); border-color: var(--green); color: #fff; }

.result-area { min-height: 300px; }
.law-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 18px; }
.law-card { background: #fff; border: 1px solid #eef0f4; border-radius: 12px; padding: 18px; cursor: pointer; transition: all .2s; display: flex; flex-direction: column; }
.law-card:hover { transform: translateY(-3px); box-shadow: 0 8px 20px rgba(26,86,219,.12); border-color: #c5dfd7; }
.law-card-top { display: flex; align-items: center; justify-content: space-between; margin-bottom: 10px; }
.law-type { font-size: 12px; padding: 3px 10px; border-radius: 12px; }
.t-falu { background: #e1f2ed; color: var(--green); }
.t-xingzheng { background: #e0f4f1; color: #0d8a7c; }
.t-jieshi { background: #f1e9fe; color: #7c3aed; }
.t-guizhang { background: #fdf1dd; color: #b45309; }
.law-title { font-size: 16px; margin: 0 0 8px; color: var(--deep); line-height: 1.4; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
.law-desc { font-size: 13px; color: #888; margin: 0 0 14px; line-height: 1.6; height: 42px; overflow: hidden; }
.hit-block { background: #fff8e9; border: 1px solid #f3dfae; border-radius: 8px; padding: 8px 10px; margin-bottom: 12px; }
.hit-item { display: flex; gap: 8px; font-size: 12.5px; color: #7a5c1e; line-height: 1.6; }
.hit-item + .hit-item { margin-top: 6px; }
.hit-no { flex: none; font-weight: 700; color: #b45309; }
.hit-text { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.hit-text :deep(mark.kw), .article-body :deep(mark.kw) { background: #ffe08a; color: #c2410c; padding: 0 1px; border-radius: 2px; font-weight: 600; }
.law-meta { margin-top: auto; display: flex; justify-content: space-between; color: #999; font-size: 12px; border-top: 1px dashed #eef0f4; padding-top: 10px; }
.law-articles { color: var(--green); font-weight: 600; }

.detail-meta { display: flex; gap: 12px; align-items: center; flex-wrap: wrap; color: #666; font-size: 13px; margin-bottom: 10px; }
.detail-summary { background: var(--paper); border-left: 3px solid var(--green); padding: 12px 14px; border-radius: 6px; color: #444; line-height: 1.7; }
.source-note { padding: 10px 14px; background: #f6f7fb; color: #606266; font-size: 13px; line-height: 1.7; border-radius: 6px; }
.article-toolbar { display: flex; justify-content: space-between; align-items: center; margin: 16px 0 10px; }
.toolbar-title { font-weight: 700; color: var(--deep); }
.article-tip { color: #999; padding: 20px; text-align: center; }
.article-jump { display: flex; flex-wrap: wrap; gap: 6px; max-height: 96px; overflow: auto; padding: 8px; background: #f6f7fb; border-radius: 8px; margin-bottom: 12px; }
.jump-chip { font-size: 12px; padding: 3px 8px; border: 1px solid #dbe2f3; border-radius: 12px; background: #fff; color: var(--green); cursor: pointer; }
.jump-chip:hover { background: var(--green); color: #fff; }
.jump-chip.active, .jump-chip.active:hover { background: #f5a623; border-color: #f5a623; color: #fff; font-weight: 700; }
.article-nav { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-top: 14px; padding-top: 12px; border-top: 1px dashed #e0e3eb; }
.nav-btn { padding: 7px 18px; border: 1px solid #c5dfd7; border-radius: 18px; background: #fff; color: var(--green); font-size: 13px; cursor: pointer; transition: all .2s; }
.nav-btn:hover:not(:disabled) { background: var(--green); color: #fff; }
.nav-btn:disabled { opacity: .4; cursor: not-allowed; }
.nav-pos { font-weight: 700; color: var(--deep); font-size: 14px; }
.article-list { max-height: 48vh; overflow-y: auto; border-top: 1px solid #eee; }
.article-item { display: flex; gap: 14px; padding: 12px 2px; border-bottom: 1px solid #f0f0f0; }
.article-item.highlight { background: #fff8e9; border-radius: 8px; padding: 12px 8px; box-shadow: inset 3px 0 0 #f5a623; }
.article-item.highlight .article-body { color: #4a3a10; }
.article-no .el-button { display: block; margin-top: 5px; }
.article-no { flex: none; font-weight: 700; color: var(--green); width: 90px; }
.article-body { line-height: 1.8; color: #333; white-space: pre-wrap; }

@media (max-width: 900px) { .law-grid { grid-template-columns: repeat(2, 1fr); } }
@media (max-width: 560px) { .law-grid { grid-template-columns: 1fr; } .hero-inner h1 { font-size: 26px; } }
</style>
