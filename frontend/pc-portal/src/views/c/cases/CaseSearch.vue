<template>
  <div class="case-search">
    <div class="page-header">
      <h2>案例检索</h2>
      <p>按案由、法院和年份筛选，查看裁判结果及关联法条</p>
    </div>
    <button class="stats-toggle" v-if="mobile" type="button" :aria-expanded="showStats" aria-controls="case-stats" @click="showStats = !showStats">
      <span>收录参考案例 <strong>{{ stats?.total ?? '—' }}</strong></span>
      <span>{{ showStats ? '收起统计' : '按统计筛选' }} {{ showStats ? '⌃' : '⌄' }}</span>
    </button>
    <section id="case-stats" v-show="!mobile || showStats" v-loading="statsLoading" class="stats-panel">
      <div v-if="!mobile" class="stats-total">
        <div class="stats-num">{{ stats?.total ?? '—' }}</div>
        <div class="stats-cap">收录参考案例</div>
      </div>
      <div class="stats-col">
        <div class="stats-title">热门案由 <span class="stats-hint">点击筛选</span></div>
        <div class="stats-chips">
          <button type="button" v-for="c in stats?.causeTop || []" :key="c.name" class="chip" :class="{ on: causeName === c.name }" @click="drillBy('causeName', c.name)">{{ c.name }} {{ c.count }}</button>
        </div>
      </div>
      <div class="stats-col">
        <div class="stats-title">常见受理法院</div>
        <div class="stats-chips">
          <button type="button" v-for="c in stats?.courtTop || []" :key="c.name" class="chip" :class="{ on: courtName === c.name }" @click="drillBy('courtName', c.name)">{{ c.name }} {{ c.count }}</button>
        </div>
      </div>
      <div class="stats-col">
        <div class="stats-title">年份分布</div>
        <div class="stats-chips">
          <button type="button" v-for="c in stats?.yearDist || []" :key="c.name" class="chip chip-year" :class="{ on: caseYear === c.name }" @click="drillBy('caseYear', c.name)">{{ c.name }} {{ c.count }}</button>
        </div>
      </div>
    </section>
    <el-card class="search-box">
      <el-form :inline="!mobile" class="case-form" @submit.prevent="search">
        <el-form-item class="fld-keyword">
          <el-input v-model="keyword" placeholder="搜索关键词（案由、法院、当事人等）" clearable @clear="search" />
        </el-form-item>
        <el-form-item v-if="mobile" class="fld-expand">
          <el-button :aria-expanded="showFilters" @click="showFilters = !showFilters">{{ showFilters ? '收起筛选' : '更多筛选' }}</el-button>
        </el-form-item>
        <el-form-item v-if="!mobile || showFilters" class="fld-xs">
          <el-input v-model="causeName" placeholder="案由" clearable />
        </el-form-item>
        <el-form-item v-if="!mobile || showFilters" class="fld-xs">
          <el-input v-model="courtName" placeholder="法院" clearable />
        </el-form-item>
        <el-form-item v-if="!mobile || showFilters" class="fld-m">
          <el-select v-model="courtLevel" placeholder="法院层级" clearable>
            <el-option label="基层法院" value="BASE" />
            <el-option label="中级法院" value="INTERMEDIATE" />
            <el-option label="高级法院" value="HIGH" />
            <el-option label="最高法院" value="SUPREME" />
          </el-select>
        </el-form-item>
        <el-form-item v-if="!mobile || showFilters" class="fld-m fld-law">
          <el-input v-model="lawArticle" placeholder="法条（如 民法典577条）" clearable />
        </el-form-item>
        <el-form-item v-if="!mobile || showFilters" class="fld-sm">
          <el-input v-model="caseYear" placeholder="年份" clearable />
        </el-form-item>
        <el-form-item class="fld-btn">
          <el-button type="primary" native-type="submit">检索</el-button>
        </el-form-item>
      </el-form>
    </el-card>
    <div v-if="!mobile || showFilters" class="search-examples">
      <span class="example-label">搜索示例：</span>
      <el-tag v-for="ex in examples" :key="ex.label" :type="ex.type || 'primary'" class="example-tag" @click="applyExample(ex)">
        {{ ex.label }}
      </el-tag>
    </div>

    <SavedSearches kind="cases" :filters="appliedFilters" :fields="searchFields" @apply="applyExample" />

    <!-- 当前筛选条件（下钻） -->
    <div v-if="activeFilters.length" class="filter-bar">
      <span class="filter-label">筛选条件：</span>
      <el-tag v-for="f in activeFilters" :key="f.field" closable type="primary" effect="plain" class="filter-tag" @close="removeFilter(f.field)">
        {{ f.label }}：{{ f.value }}
      </el-tag>
      <el-button text type="primary" size="small" @click="clearAllFilters">清除全部</el-button>
      <span class="filter-count">共 {{ total }} 条结果</span>
    </div>
    <el-table v-if="!mobile" v-loading="loading" :data="cases" stripe style="margin-top:20px" @row-click="showDetail">
      <el-table-column v-if="terms.length" label="相对匹配度" width="100" align="center">
        <template #default="{ row }">
          <el-progress :percentage="matchPercent(row.score)" :stroke-width="12" :format="() => matchPercent(row.score) + '%'" />
        </template>
      </el-table-column>
      <el-table-column label="案由" width="160">
        <template #default="{ row }">
          <span v-html="highlightTerms(row.causeName)"></span>
        </template>
      </el-table-column>
      <el-table-column prop="courtName" label="法院" width="200" />
      <el-table-column prop="caseYear" label="年份" width="80" />
      <el-table-column label="命中片段" min-width="300">
        <template #default="{ row }">
          <span class="snippet" v-html="snippet(row)"></span>
        </template>
      </el-table-column>
      <el-table-column label="判决结果" width="120">
        <template #default="{ row }">
          <span v-html="highlightTerms(row.judgmentResult)"></span>
        </template>
      </el-table-column>
    </el-table>

    <!-- 移动端卡片列表 -->
    <div v-else v-loading="loading" class="m-case-list">
      <div v-for="row in cases" :key="row.id" class="m-case-card" role="button" tabindex="0" @click="showDetail(row)" @keydown.enter.prevent="showDetail(row)" @keydown.space.prevent="showDetail(row)">
        <div class="m-card-top">
          <span class="m-cause" v-html="highlightTerms(row.causeName)"></span>
          <span v-if="terms.length" class="m-badge">{{ matchPercent(row.score) }}%</span>
        </div>
        <div class="m-card-meta">
          <span>{{ row.courtName }}</span>
          <span>{{ row.caseYear }}</span>
        </div>
        <div class="m-snippet" v-html="snippet(row)"></div>
        <el-tag v-if="row.judgmentResult" size="small" type="warning" effect="plain" class="m-result">
          {{ row.judgmentResult }}
        </el-tag>
      </div>
      <el-empty v-if="!loading && cases.length === 0" description="暂无匹配案例" />
    </div>
    <el-pagination v-if="total > 0" background layout="prev, pager, next, total" :total="total" :page-size="size" :current-page="page" @current-change="onPageChange" style="margin-top:20px;text-align:center" />
    <el-dialog v-model="detailVisible" title="案例详情" :width="mobile ? '94%' : '800px'">
      <template v-if="currentCase">
        <div class="fzt-heading">
          <h3 v-html="highlightTerms(currentCase.causeName)"></h3>
          <el-button type="primary" plain size="small" @click="research.open('CASE', currentCase.id, currentCase.causeName)">保存案例或批注</el-button>
        </div>
        <p><strong>法院：</strong>{{ currentCase.courtName }} <strong>年份：</strong>{{ currentCase.caseYear }}</p>
        <p><strong>关键词：</strong><span v-html="highlightTerms(currentCase.keywords)"></span></p>
        <p><strong>收录来源：</strong>{{ currentCase.source === 'SEED_REF' ? '模拟案例' : (currentCase.source || '未标注，请核对原文') }}</p>
        <p v-if="terms.length"><strong>本页相对匹配度：</strong><el-progress :percentage="matchPercent(currentCase.score)" :stroke-width="16" :format="() => matchPercent(currentCase.score) + '%'" style="display:inline-flex;width:200px;vertical-align:middle;margin-left:8px" /></p>
        <el-divider />
        <h4>摘要</h4>
        <p v-html="highlightTerms(currentCase.abstractText)"></p>
        <el-divider />
        <h4>争议焦点</h4>
        <p v-html="highlightTerms(currentCase.focusPoints)"></p>
        <el-divider />
        <h4>判决依据</h4>
        <p v-if="currentCase.judgmentBasis" v-html="highlightTerms(currentCase.judgmentBasis)"></p>
        <p v-else style="color:#999">暂无判决依据提炼</p>
        <div v-if="refLoading" class="ref-tip">正在解析关联法条…</div>
        <div v-else-if="lawRefs.length" class="ref-block">
          <div class="ref-head">关联法条（可点击跳转法规库查看全文）</div>
          <div v-for="(r, i) in lawRefs" :key="i" class="ref-item">
            <button class="ref-no" :disabled="!r.regulationId" @click="openRef(r)">{{ r.articleNo }}</button>
            <div class="ref-main">
              <div class="ref-law">{{ r.lawTitle }}</div>
              <div v-if="r.matched" class="ref-content" :title="r.content">{{ r.content }}</div>
              <el-tag v-else size="small" type="info">{{ r.regulationId ? '所引条文尚未匹配，请核对原文' : '该法规尚未收录' }}</el-tag>
            </div>
          </div>
        </div>
        <el-divider />
        <h4>判决结果</h4>
        <p v-html="highlightTerms(currentCase.judgmentResult)"></p>
        <details v-if="currentCase.fullText" class="full-text">
          <summary>查看收录原文</summary>
          <p>{{ currentCase.fullText }}</p>
        </details>
        <section v-if="currentCase.fullText && user.isLoggedIn" class="analysis">
          <h4>AI 辅助分析</h4>
          <p class="fzt-sub">点击后将向已配置的模型发送该案例的原文。结果仅供参考，请与裁判文书核对。</p>
          <template v-if="suggestion">
            <p v-if="suggestion.focus"><strong>模型归纳的争议焦点</strong>{{ suggestion.focus }}</p>
            <p v-if="suggestion.basis"><strong>模型归纳的依据</strong>{{ suggestion.basis }}</p>
          </template>
          <el-button type="primary" plain :loading="analyzing" @click="analyze">{{ suggestion ? '重新分析' : '分析本案' }}</el-button>
        </section>
      </template>
    </el-dialog>
    <ResearchEditor ref="research" />
  </div>
</template>

<script setup>
import { ref, computed, onMounted, watch } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import { useUserStore } from '@/store/user'
import { caseApi, regulationApi } from '@/api'
import { highlight } from '@/utils/highlight'
import { useMobile } from '@/utils/device'
import { readSearchState, searchQuery } from '@/utils/searchQuery'
import SavedSearches from '@/components/SavedSearches.vue'
import ResearchEditor from '@/views/c/research/ResearchEditor.vue'

const research = ref(null)

const router = useRouter()
const route = useRoute()
const searchFields = {
  keyword: null, causeName: null, courtName: null, caseYear: null, lawArticle: null,
  courtLevel: ['BASE', 'INTERMEDIATE', 'HIGH', 'SUPREME'],
}
const mobile = useMobile()
const showStats = ref(false)
const showFilters = ref(false)
const stats = ref(null)
const statsLoading = ref(false)
const keyword = ref('')
const causeName = ref('')
const courtName = ref('')
const caseYear = ref('')
const lawArticle = ref('')
const courtLevel = ref('')
const cases = ref([])
const total = ref(0)
const page = ref(1)
const size = ref(20)
const loading = ref(false)
const detailVisible = ref(false)
const user = useUserStore()
const currentCase = ref(null)
const suggestion = ref(null)
const analyzing = ref(false)
let detailVersion = 0
const refLoading = ref(false)
const lawRefs = ref([])

const appliedFilters = ref({})
let searchVersion = 0

const terms = computed(() => {
  const t = appliedFilters.value.keyword
  if (!t) return []
  return t.split(/[\s,，、;；]+/).filter(x => !!x)
})

function highlightTerms(text) {
  return highlight(text, terms.value)
}

/** 命中片段：从首个命中词处截取上下文窗口，两端省略 */
function snippet(row) {
  if (!row) return ''
  const candidates = [row.focusPoints, row.abstractText, row.fullText, row.judgmentResult].filter(Boolean)
  for (const raw of candidates) {
    const t = String(raw).replace(/\s+/g, ' ').trim()
    if (!t) continue
    if (!terms.value.length) {
      return highlight(t.slice(0, 84)) + (t.length > 84 ? '…' : '')
    }
    let best = -1
    let bestLen = 0
    const lower = t.toLowerCase()
    for (const term of terms.value) {
      if (!term) continue
      const idx = lower.indexOf(term.toLowerCase())
      if (idx >= 0 && (best < 0 || idx < best)) { best = idx; bestLen = term.length }
    }
    if (best >= 0) {
      const before = Math.max(0, best - 20)
      const after = Math.min(t.length, best + bestLen + 52)
      const html = (before > 0 ? '…' : '') + highlightTerms(t.slice(before, after)) + (after < t.length ? '…' : '')
      return html
    }
  }
  return ''
}

const examples = [
  { label: '买卖合同纠纷', keyword: '买卖合同' },
  { label: '交通事故赔偿', keyword: '交通事故' },
  { label: '离婚 财产分割', keyword: '离婚 财产分割' },
  { label: '租赁合同', keyword: '租赁合同' },
  { label: '劳动合同争议', keyword: '劳动合同' },
  { label: '北京市法院案例', keyword: '', courtName: '北京' },
  { label: '2024年案例', keyword: '', caseYear: '2024' },
]

function applyExample(ex) {
  keyword.value = ex.keyword || ''
  causeName.value = ex.causeName || ''
  courtName.value = ex.courtName || ''
  caseYear.value = ex.caseYear || ''
  lawArticle.value = ex.lawArticle || ''
  courtLevel.value = ex.courtLevel || ''
  return search()
}

function search() {
  showFilters.value = false
  page.value = 1
  appliedFilters.value = {
    keyword: keyword.value.trim() || undefined,
    causeName: causeName.value.trim() || undefined,
    courtName: courtName.value.trim() || undefined,
    caseYear: String(caseYear.value || '').trim() || undefined,
    lawArticle: lawArticle.value.trim() || undefined,
    courtLevel: courtLevel.value || undefined,
  }
  return loadResults()
}

async function loadResults(syncUrl = true) {
  const version = ++searchVersion
  if (syncUrl) syncSearchQuery()
  loading.value = true
  try {
    const data = await caseApi.search({
      ...appliedFilters.value,
      page: page.value,
      size: size.value,
    })
    if (version !== searchVersion) return
    const lastPage = Math.max(1, Math.ceil((data.total || 0) / size.value))
    if (page.value > lastPage) {
      page.value = lastPage
      if (data.total > 0) return loadResults()
      syncSearchQuery()
    }
    cases.value = data.list || []
    total.value = data.total || 0
  } catch {
    if (version !== searchVersion) return
    cases.value = []
    total.value = 0
  } finally {
    if (version === searchVersion) loading.value = false
  }
}

function onPageChange(p) { page.value = p; return loadResults() }

async function loadStats() {
  statsLoading.value = true
  try {
    stats.value = await caseApi.stats()
  } catch {
    stats.value = null
  } finally {
    statsLoading.value = false
  }
}

const filterLabels = { causeName: '案由', courtName: '法院', caseYear: '年份', keyword: '关键词', lawArticle: '法条', courtLevel: '法院层级' }
const courtLevelLabels = { BASE: '基层法院', INTERMEDIATE: '中级法院', HIGH: '高级法院', SUPREME: '最高法院' }

/** 使用已提交条件渲染标签，编辑中的输入不影响现有结果。 */
const activeFilters = computed(() => {
  const out = []
  const fields = Object.keys(filterLabels).map(field => ({ field, value: appliedFilters.value[field] }))
  for (const { field, value } of fields) {
    if (value) out.push({ field, label: filterLabels[field], value: field === 'courtLevel' ? courtLevelLabels[value] || value : value })
  }
  return out
})

/** 点击统计面板 chip 下钻筛选；再点同级 chip 可取消 */
function drillBy(field, value) {
  showStats.value = false
  if (field === 'causeName') causeName.value = causeName.value === value ? '' : value
  else if (field === 'courtName') courtName.value = courtName.value === value ? '' : value
  else if (field === 'caseYear') caseYear.value = caseYear.value === value ? '' : value
  search()
}

function removeFilter(field) {
  if (field === 'causeName') causeName.value = ''
  else if (field === 'courtName') courtName.value = ''
  else if (field === 'caseYear') caseYear.value = ''
  else if (field === 'keyword') keyword.value = ''
  else if (field === 'lawArticle') lawArticle.value = ''
  else if (field === 'courtLevel') courtLevel.value = ''
  return search()
}

function clearAllFilters() {
  causeName.value = ''
  courtName.value = ''
  caseYear.value = ''
  keyword.value = ''
  lawArticle.value = ''
  courtLevel.value = ''
  return search()
}

function syncSearchQuery() {
  const query = searchQuery(appliedFilters.value, page.value, searchFields)
  const state = readSearchState(route.query, searchFields)
  if (JSON.stringify(query) !== JSON.stringify(searchQuery(state.filters, state.page, searchFields))) {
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
  causeName.value = state.filters.causeName || ''
  courtName.value = state.filters.courtName || ''
  caseYear.value = state.filters.caseYear || ''
  lawArticle.value = state.filters.lawArticle || ''
  courtLevel.value = state.filters.courtLevel || ''
  return true
}

watch(() => route.query, () => {
  if (restoreSearchQuery()) return loadResults(false)
})

onMounted(() => {
  restoreSearchQuery()
  loadStats()
  return loadResults(false)
})

async function showDetail(row) {
  const version = ++detailVersion
  try {
    const data = await caseApi.getById(row.id)
    if (version !== detailVersion) return
    currentCase.value = { ...data, score: row.score }
    suggestion.value = null
    analyzing.value = false
    detailVisible.value = true
    resolveRefs(data.judgmentBasis, version)
  } catch { /* API errors are shown by the request interceptor. */ }
}

async function analyze() {
  if (analyzing.value || !user.isLoggedIn || !currentCase.value?.fullText) return
  const version = detailVersion
  analyzing.value = true
  try {
    const result = await caseApi.analysis(currentCase.value.id)
    if (version === detailVersion) suggestion.value = result
  } catch { /* Keep the last successful suggestion available for comparison. */ }
  finally { if (version === detailVersion) analyzing.value = false }
}

async function resolveRefs(quote, version) {
  lawRefs.value = []
  if (!quote) { refLoading.value = false; return }
  refLoading.value = true
  try {
    const data = await regulationApi.resolveRefs(quote)
    if (version === detailVersion) lawRefs.value = data || []
  } catch { /* The interceptor reports a failed lookup. */ }
  finally { if (version === detailVersion) refLoading.value = false }
}

function openRef(r) {
  if (!r.regulationId) return
  router.push({ path: '/regulations', query: { law: r.regulationId, article: r.articleNo, fromCase: route.fullPath } })
}

function matchPercent(score) {
  if (!score || score <= 0) return 0
  const max = Math.max(...cases.value.map(c => c.score || 0), 1)
  return Math.min(Math.round((score / max) * 100), 100)
}
</script>

<style scoped>
.full-text, .analysis { margin-top: 20px; background: var(--paper); padding: 14px 16px; border-radius: 10px; }
.full-text summary { cursor: pointer; color: var(--green); }
.full-text p, .analysis p { white-space: pre-wrap; line-height: 1.75; margin: 10px 0; }
.analysis strong { display: block; }
.case-search { max-width: 1200px; margin: 0 auto; padding: 32px 20px; }
.page-header { margin-bottom: 24px; }
.page-header h2 { font-size: 24px; }
.page-header p { color: #666; }
.search-box { margin-bottom: 0; }
.case-form .fld-keyword :deep(.el-input) { width: 400px; }
.case-form .fld-xs :deep(.el-input) { width: 160px; }
.case-form .fld-md :deep(.el-input), .case-form .fld-m :deep(.el-input) { width: 190px; }
.case-form .fld-m :deep(.el-select) { width: 140px; }
.case-form .fld-sm :deep(.el-input) { width: 120px; }
/* 移动端卡片列表 */
.m-case-list { display: flex; flex-direction: column; gap: 12px; margin-top: 20px; }
.m-case-card { background: #fff; border: 1px solid #eef0f4; border-radius: 12px; padding: 14px 16px; cursor: pointer; transition: all .2s; }
.m-case-card:active { background: var(--paper); }
.m-card-top { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.m-cause { font-size: 15px; font-weight: 700; color: var(--deep); }
.m-badge { flex: none; font-size: 12px; font-weight: 700; color: #e6a23c; background: #fdf6ec; border: 1px solid #f5dab1; border-radius: 12px; padding: 2px 8px; }
.m-card-meta { display: flex; gap: 12px; margin: 8px 0 6px; color: #888; font-size: 12px; }
.m-snippet { font-size: 13px; color: #444; line-height: 1.6; display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden; }
.m-result { margin-top: 8px; max-width: 100%; height: auto; white-space: normal; padding: 4px 8px; line-height: 1.5; }
.stats-toggle { width: 100%; border: 0; border-radius: 12px; padding: 14px 16px; display: flex; justify-content: space-between; align-items: center; background: var(--deep); color: white; font-size: 13px; margin-bottom: 14px; }
.stats-toggle strong { margin-left: 6px; color: #ffe4b5; font-size: 19px; }
@media (max-width: 760px) {
  .case-form { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
  .case-form .fld-keyword, .case-form .fld-law { grid-column: 1 / -1; }
  .case-form .fld-law { grid-row: 5; }
  .case-form .fld-btn { grid-area: 2 / 2; }
  .case-form .el-button { width: 100%; }
  .case-search .case-form :deep(.el-form-item) { margin: 0; }
  .m-case-card { overflow-wrap: anywhere; }
  .filter-bar .el-tag { max-width: 100%; }
  .filter-tag :deep(.el-tag__content) { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
}
@media (max-width: 760px) { .stats-panel { flex-direction: column; gap: 18px; } .stats-chips { max-width: 100%; } .case-search { padding: 16px 12px; } .page-header h2 { font-size: 20px; } .case-form :deep(.el-form-item) { margin-bottom: 12px; } .case-form :deep(.el-input), .case-form :deep(.el-select) { width: 100% !important; } }
.search-examples { margin-top: 12px; display: flex; align-items: center; flex-wrap: wrap; gap: 8px; }
.example-label { font-size: 13px; color: #999; white-space: nowrap; }
.example-tag { cursor: pointer; }
.example-tag:hover { opacity: .8; }
.stats-panel { background: linear-gradient(135deg, var(--deep) 0%, var(--green) 100%); border-radius: 14px; padding: 22px 24px; margin-bottom: 18px; color: #fff; display: flex; align-items: flex-start; gap: 28px; flex-wrap: wrap; }
.stats-total { text-align: center; min-width: 120px; }
.stats-num { font-size: 40px; font-weight: 800; line-height: 1; }
.stats-cap { font-size: 13px; opacity: .85; margin-top: 8px; }
.stats-col { min-width: 0; }
.stats-title { font-size: 13px; opacity: .9; margin-bottom: 10px; font-weight: 600; }
.stats-hint { font-weight: 400; opacity: .7; font-size: 11px; margin-left: 4px; }
.stats-chips { display: flex; flex-wrap: wrap; gap: 8px; max-width: 460px; }
.chip { font-size: 12px; padding: 4px 10px; background: rgba(255,255,255,.16); border: 1px solid rgba(255,255,255,.3); border-radius: 14px; color: #fff; cursor: pointer; }
.stats-col .chip:hover { background: #fff; color: var(--green); }
.chip.on, .chip.on:hover { background: #ffd666; border-color: #ffd666; color: var(--deep); font-weight: 700; }
.chip-year { cursor: pointer; }
.filter-bar { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; margin-top: 14px; padding: 10px 14px; background: var(--paper); border: 1px dashed #c5dfd7; border-radius: 10px; }
.filter-label { font-size: 13px; color: var(--green); font-weight: 600; white-space: nowrap; }
.filter-count { margin-left: auto; font-size: 12px; color: #999; white-space: nowrap; }
:deep(mark.kw) { color: #e74c3c; font-weight: 700; background: #fff3cd; padding: 0 2px; border-radius: 2px; }
.snippet { font-size: 13px; color: #444; line-height: 1.6; display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden; }
.ref-tip { color: #999; font-size: 13px; padding: 6px 0; }
.ref-block { background: var(--paper); border: 1px solid var(--line); border-radius: 10px; padding: 12px 14px; margin-top: 6px; }
.ref-head { font-size: 12px; color: var(--green); font-weight: 600; margin-bottom: 10px; }
.ref-item { display: flex; gap: 10px; align-items: flex-start; padding: 8px 0; border-top: 1px dashed var(--line); }
.ref-item:first-of-type { border-top: none; padding-top: 0; }
.ref-no { flex: none; font-size: 13px; font-weight: 700; color: var(--green); background: #fff; border: 1px solid var(--green); border-radius: 6px; padding: 4px 8px; cursor: pointer; min-width: 88px; text-align: center; transition: all .2s; }
.ref-no:hover { background: var(--green); color: #fff; }
.ref-main { min-width: 0; }
.ref-law { font-size: 12px; color: #666; margin-bottom: 4px; }
.ref-content { font-size: 13px; color: #333; line-height: 1.7; display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden; }
</style>
