<template>
  <div class="case-search">
    <div class="page-header">
      <h2>案例检索</h2>
      <p>按案名、案由或法条检索，查看办案要点和关联条文。</p>
      <router-link to="/case-analytics">全库裁判统计 →</router-link>　
      <router-link to="/case-watch">案例追踪 →</router-link>　
      <router-link to="/case-follow">单篇追踪 →</router-link>　
      <router-link to="/studio">类案对比与研究报告 →</router-link>
      <SearchReport />
      <LibraryFreshness group="cases" :status="stats?.library" />
    </div>
    <PracticeLibrary :selected-url="practiceBatch" @clear-topic="clearTopic" />
    <IpLibrary :selected-url="ipBatch" @clear-topic="clearTopic" @select-topic="selectIpTopic" />
    <div class="collection-switch" role="group" aria-label="选择案例资料库">
      <button type="button" :aria-pressed="!isIndex" @click="switchCollection(false)">
        站内案例 <span>{{ stats?.total ?? '—' }}</span>
      </button>
      <button type="button" :aria-pressed="isIndex" @click="switchCollection(true)">
        官方原文索引 <span>{{ linkTotal }}</span>
      </button>
    </div>
    <div v-if="returnToLaw" class="law-return">
      <el-button link type="primary" @click="router.push(returnToLaw)">‹ 返回所查条文</el-button>
      <span v-if="!isIndex && lawArticle">按法规名称和条号查找公开引文，请结合案涉时间核对引用版本。</span>
    </div>
    <OfficialCaseIndex v-if="isIndex" :counts="stats?.linkCounts" />
    <template v-else>
    <button class="stats-toggle" v-if="mobile" type="button" :aria-expanded="showStats" aria-controls="case-stats" @click="showStats = !showStats">
      <span>收录案例 <strong>{{ stats?.total ?? '—' }}</strong><small v-if="stats?.sourceCounts?.demo">含 {{ stats.sourceCounts.demo }} 个模拟案例</small></span>
      <span>{{ showStats ? '收起统计' : '按统计筛选' }} {{ showStats ? '⌃' : '⌄' }}</span>
    </button>
    <section id="case-stats" v-show="!mobile || showStats" v-loading="statsLoading" class="stats-panel">
      <div v-if="!mobile" class="stats-total">
        <div class="stats-num">{{ stats?.total ?? '—' }}</div>
        <div class="stats-cap">收录案例<span v-if="stats?.sourceCounts?.demo">（含 {{ stats.sourceCounts.demo }} 个模拟）</span></div>
        <button class="stats-more" type="button" :aria-expanded="showStats" @click="showStats = !showStats">{{ showStats ? '收起统计' : '展开统计' }}</button>
      </div>
      <div class="stats-col">
        <div class="stats-title">案由与主题 <span class="stats-hint">点击筛选</span></div>
        <div class="stats-chips">
          <button type="button" v-for="c in (stats?.causeTop || []).slice(0, showStats ? 8 : 4)" :key="c.name" class="chip" :class="{ on: causeName === c.name }" @click="drillBy('causeName', c.name)">{{ c.name }} {{ c.count }}</button>
        </div>
      </div>
      <div v-if="stats?.courtTop?.length" class="stats-col">
        <div class="stats-title">已标注的法院</div>
        <div class="stats-chips">
          <button type="button" v-for="c in (stats?.courtTop || []).slice(0, showStats ? 8 : 3)" :key="c.name" class="chip" :class="{ on: courtName === c.name }" @click="drillBy('courtName', c.name)">{{ c.name }} {{ c.count }}</button>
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
          <el-input v-model="keyword" placeholder="输入案名、案由、入库编号或指导案例编号" aria-label="案例关键词" clearable @clear="search" />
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
          <el-input v-model="lawArticle" placeholder="法条，如 民法典577条" aria-label="关联法条" clearable />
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

    <div class="source-tabs" role="group" aria-label="按案例来源筛选">
      <button type="button" :aria-pressed="!sourceType" @click="selectSource('')">全部案例</button>
      <button v-for="(label, key) in sourceLabels" :key="key" type="button" :aria-pressed="sourceType === key"
        @click="selectSource(key)">{{ label }}<span v-if="stats?.sourceCounts">{{ stats.sourceCounts[key] || 0 }}</span></button>
    </div>

    <p v-if="sourceType === 'reference'" class="case-meta">
      参考案例来自 CaseReaderCN 整理版，可按完整入库编号精确检索。引用前请核对官方原文。
    </p>
    <SavedSearches kind="cases" :filters="appliedFilters" :fields="searchFields" @apply="applyExample" />

    <!-- 当前筛选条件（下钻） -->
    <div v-if="activeFilters.length" class="filter-bar">
      <span class="filter-label">筛选条件：</span>
      <el-tag v-for="f in activeFilters" :key="f.field" closable type="primary" effect="plain" class="filter-tag" @close="removeFilter(f.field)">
        {{ f.label }}：{{ f.value }}
      </el-tag>
      <el-button text type="primary" size="small" @click="clearAllFilters">清除全部</el-button>
    </div>
    <div class="result-order">
      <span role="status">{{ loadError ? '无法读取结果' : loading ? '检索中…' : '共 ' + total + ' 条结果' }}</span>
      <label>排序
        <select aria-label="案例排序" :value="sort" @change="changeSort($event.target.value)">
          <option value="relevance">{{ terms.length ? '相关度优先' : '默认排序' }}</option>
          <option value="newest">年份从新到旧</option>
          <option value="oldest">年份从旧到新</option>
        </select>
      </label>
    </div>
    <el-empty v-if="loadError" description="案例加载失败，请检查连接后重试">
      <el-button type="primary" plain @click="retryList">重新加载</el-button>
    </el-empty>
    <el-empty v-else-if="!loading && cases.length === 0"
      :description="activeFilters.length ? '没有找到匹配的案例，请调整检索条件' : '暂未收录案例，请联系管理员导入资料'">
      <el-button plain type="primary" @click="switchCollection(true)">在官方原文索引中查找</el-button>
    </el-empty>
    <el-table v-else-if="!mobile" v-loading="loading" :data="cases" class="case-table" @row-click="showDetail">
      <el-table-column label="案例名称与主题" min-width="218">
        <template #default="{ row }">
          <button class="case-title" type="button" @click.stop="showDetail(row)" v-html="highlightTerms(caseTitle(row))"></button>
          <div class="case-labels">
            <span v-if="courtSource(row)" class="source-badge">{{ sourceLabels[sourceKind(row)] }}</span>
            <span v-if="isReference(row)" class="source-badge">参考案例 · {{ entryNumber(row) }}</span>
            <span v-if="row.retired" class="source-badge demo">不再参照</span>
            <span v-if="isDemo(row)" class="source-badge demo">模拟案例</span>
            <span v-if="courtSource(row)">{{ row.causeName }}</span>
          </div>
        </template>
      </el-table-column>
      <el-table-column label="法院或发布机关" min-width="125">
        <template #default="{ row }">
          <span v-html="highlightTerms(row.courtName || publisher(row))"></span>
          <div class="case-year">{{ caseYearText(row) }}</div>
        </template>
      </el-table-column>
      <el-table-column :label="terms.length ? '命中片段' : '办案要点与摘要'" min-width="182">
        <template #default="{ row }">
          <span class="snippet" v-html="snippet(row)"></span>
        </template>
      </el-table-column>
      <el-table-column width="76" align="center">
        <template #default="{ row }">
          <el-button link type="primary" @click.stop="showDetail(row)">详情</el-button>
        </template>
      </el-table-column>
    </el-table>

    <div v-else v-loading="loading" class="m-case-list">
      <div v-for="row in cases" :key="row.id" class="m-case-card" role="button" tabindex="0" @click="showDetail(row)" @keydown.enter.prevent="showDetail(row)" @keydown.space.prevent="showDetail(row)">
        <div class="m-card-top">
          <span class="m-cause" v-html="highlightTerms(caseTitle(row))"></span>
        </div>
        <div class="m-card-meta">
          <span v-if="courtSource(row)" class="source-badge">{{ sourceLabels[sourceKind(row)] }}</span>
          <span v-if="isReference(row)" class="source-badge">参考案例 · {{ entryNumber(row) }}</span>
            <span v-if="row.retired" class="source-badge demo">不再参照</span>
          <span v-if="isDemo(row)" class="source-badge demo">模拟案例</span>
          <span v-if="row.courtName">{{ row.courtName }}</span>
          <span>{{ caseYearText(row) }}</span>
        </div>
        <div class="m-snippet" v-html="snippet(row)"></div>
      </div>
    </div>
    <el-pagination v-if="total > size" background :layout="mobile ? 'prev, pager, next' : 'prev, pager, next, total'"
      :pager-count="mobile ? 5 : 7" :total="total" :page-size="size" :current-page="page" @current-change="onPageChange"
      style="margin-top:20px;justify-content:center" />
    <el-dialog v-model="detailVisible" title="案例详情" :width="mobile ? '94%' : '850px'" top="5vh" destroy-on-close>
      <template v-if="currentCase">
        <div class="fzt-heading">
          <h3 v-html="highlightTerms(caseTitle(currentCase))"></h3>
          <router-link :to="{path:'/case-insights',query:{id:currentCase.id}}">案例深度分析与推荐</router-link>
          <router-link :to="{path:'/studio',query:{example:currentCase.id}}">加入类案对比</router-link>
          <SearchReport v-if="currentCase.id && !isDemo(currentCase)" :record="currentCase"
            :title="caseTitle(currentCase)" :facts="caseFacts(currentCase)" :url="courtSource(currentCase)" :number="entryNumber(currentCase)" />
          <el-button v-if="user.isLoggedIn" size="small" :loading="following" @click="followCase">关注单篇</el-button>
          <el-button type="primary" plain size="small" @click="research.open('CASE', currentCase.id, caseTitle(currentCase))">保存案例或批注</el-button>
        </div>
        <div class="case-meta">
          <a v-if="courtSource(currentCase)" :href="courtSource(currentCase)" target="_blank" rel="noopener noreferrer">{{ publisher(currentCase) }}原文 ↗</a>
          <template v-else-if="entryNumber(currentCase)">
            <label>入库编号 <input class="entry-id" readonly :value="entryNumber(currentCase)" @click="$event.target.select()" /></label>
            <span>CaseReaderCN 整理版，请按编号核对人民法院案例库原文</span>
          </template>
          <span v-else-if="isDemo(currentCase)" class="source-badge demo">模拟案例，仅供演示</span>
          <span v-else>{{ currentCase.source || '未标注来源，请核对原文' }}</span>
          <span v-if="currentCase.courtName">{{ currentCase.courtName }}</span><span>{{ caseYearText(currentCase) }}</span>
          <span v-if="currentCase.retired" class="source-badge demo">已通知不再参照</span>
        </div>
        <p class="case-tags" v-if="caseTags(currentCase)" v-html="highlightTerms(caseTags(currentCase))"></p>
        <div v-if="currentCase.focusPoints" class="case-points">
          <h4>{{ mediation(currentCase) ? '调解指引' : isBatch(currentCase) ? '案例要点与意义' : isReference(currentCase) ? '裁判要旨' : courtSource(currentCase) ? '裁判要点' : '争议焦点' }}</h4>
          <p class="case-body" v-html="highlightTerms(currentCase.focusPoints)"></p>
        </div>
        <h4>{{ courtSource(currentCase) ? '相关法条' : '判决依据' }}</h4>
        <p class="case-body" v-if="currentCase.judgmentBasis" v-html="highlightTerms(currentCase.judgmentBasis)"></p>
        <p v-else class="ref-tip">该案例未列明关联法条</p>
        <div v-if="refLoading" class="ref-tip">正在解析关联法条…</div>
        <div v-else-if="lawRefs.length" class="ref-block">
          <div class="ref-head">点击条号查看库内收录版本。案件适用的版本可能不同，请对照案例原文核实。</div>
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
        <h4>{{ courtSource(currentCase) ? '基本案情' : '摘要' }}</h4>
        <p class="case-body" v-html="highlightTerms(caseFacts(currentCase))"></p>
        <h4 v-if="currentCase.judgmentResult">{{ mediation(currentCase) ? '调解结果' : isBatch(currentCase) ? '案件办理与结果' : '裁判结果' }}</h4>
        <p v-if="currentCase.judgmentResult" class="case-body" v-html="highlightTerms(currentCase.judgmentResult)"></p>
        <details v-if="currentCase.fullText" class="full-text">
          <summary>查看收录原文</summary>
          <TextFinder :key="currentCase.id" :text="currentCase.fullText" />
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
    </template>
  </div>
</template>

<script setup>
import SearchReport from '@/components/SearchReport.vue'
import TextFinder from '../research/TextFinder.vue'
import { ref, computed, onMounted, watch } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import { useUserStore } from '@/store/user'
import { caseApi, regulationApi } from '@/api'
import { highlight } from '@/utils/highlight'
import { useMobile } from '@/utils/device'
import { readSearchState, searchQuery, regulationReturnPath } from '@/utils/searchQuery'
import LibraryFreshness from '@/components/LibraryFreshness.vue'
import PracticeLibrary from './PracticeLibrary.vue'
import IpLibrary from './IpLibrary.vue'
import OfficialCaseIndex from './OfficialCaseIndex.vue'
import SavedSearches from '@/components/SavedSearches.vue'
import ResearchEditor from '@/views/c/research/ResearchEditor.vue'

const research = ref(null)

const mediation = row => /^指导案例\d+号,指导性案例\d+号,调解指引,/.test(row.keywords || '')
const following = ref(false)
async function followCase() {
  if (following.value) return
  following.value = true
  try {
    const follow = await caseApi.follow(currentCase.value.id)
    await router.push({ path: '/case-follow', query: { follow } })
  } catch { /* Request interceptor displays errors. */ }
  finally { following.value = false }
}
const router = useRouter()
const route = useRoute()
const sourceLabels = { guidance: '最高法指导性案例', court: '最高法典型案例', procuratorial: '最高检指导性案例', spp: '最高检典型案例', reference: '入库参考案例' }
const searchFields = {
  sourceType: Object.keys(sourceLabels), sort: ['newest', 'oldest'],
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
const sourceType = ref('')
const sort = ref('relevance')
const isIndex = computed(() => route.query.view === 'links')
const practiceBatch = computed(() => route.query.topic === 'practice' && typeof route.query.batch === 'string' ? route.query.batch : '')
const ipBatch = computed(() => route.query.topic === 'ip' && typeof route.query.batch === 'string' ? route.query.batch : '')
function selectIpTopic(url) {
  if (url) return router.replace({ query: { ...route.query, topic: 'ip', batch: url } })
  return clearTopic()
}
function clearTopic() {
  const query = { ...route.query }
  delete query.topic
  delete query.batch
  return router.replace({ query })
}
const returnToLaw = computed(() => regulationReturnPath(route.query.fromLaw))
const linkTotal = computed(() => stats.value?.linkCounts
  ? Object.values(stats.value.linkCounts).reduce((n, count) => n + Number(count || 0), 0) : '—')
const cases = ref([])
const total = ref(0)
const page = ref(1)
const size = ref(20)
const loading = ref(false)
const loadError = ref(false)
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


function sourceKind(row) {
  const url = row.source || ''
  if (/^https:\/\/www\.court\.gov\.cn\/shenpan\/xiangqing\/\d+\.html$/.test(url)) return 'guidance'
  if (/^https:\/\/www\.court\.gov\.cn\/zixun\/xiangqing\/\d+\.html#case-[a-f0-9]{32}$/.test(url)) return 'court'
  const match = /^https:\/\/www\.spp\.gov\.cn\/(?:[a-z0-9_]+\/){1,4}\d{6}\/t\d{8}_\d+\.shtml#(case|procuratorial)-[a-f0-9]{32}$/.exec(url)
  return match ? (match[1] === 'case' ? 'spp' : 'procuratorial') : ''
}

function courtSource(row) {
  return sourceKind(row) ? row.source.split('#')[0] : null
}

function publisher(row) {
  const kind = sourceKind(row)
  if (!kind) return ''
  return kind === 'spp' || kind === 'procuratorial' ? '最高人民检察院' : '最高人民法院'
}

function isBatch(row) {
  return Boolean(courtSource(row) && row.source.includes('#'))
}

function caseYearText(row) {
  if (!row.caseYear) return ''
  return row.caseYear + (isBatch(row) || (sourceKind(row) === 'guidance' && !row.courtName) ? ' 年发布' : ' 年')
}

function selectSource(key) {
  sourceType.value = sourceType.value === key ? '' : key
  return search()
}

function isDemo(row) {
  return ['本地演示案例', 'SEED_REF'].includes(row.source)
}

function entryNumber(row) {
  return isReference(row) ? row.source.match(/\d{4}-\d{2}-\d-\d{3}-\d{3}$/)?.[0] || '' : ''
}

function isReference(row) {
  return row.source?.startsWith('人民法院案例库参考案例（CaseReaderCN ')
}

function caseTitle(row) {
  if ((courtSource(row) || isReference(row)) && row.abstractText) return row.abstractText.split('\n', 1)[0]
  return row.causeName || '案例详情'
}

function caseFacts(row) {
  return (courtSource(row) || isReference(row)) ? (row.abstractText || '').replace(/^[^\n]*\n/, '') : row.abstractText
}

function caseTags(row) {
  const tags = row.keywords || ''
  return courtSource(row) ? tags.split(',').filter(t => !/^指导性?案例\d+号$/.test(t)).join(' · ') : tags
}

function highlightTerms(text) {
  return highlight(text, terms.value)
}

/** 命中片段：从首个命中词处截取上下文窗口，两端省略 */
function snippet(row) {
  if (!row) return ''
  const candidates = [row.focusPoints, caseFacts(row), row.judgmentBasis, row.judgmentResult, row.fullText].filter(Boolean)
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
  const fallback = String(candidates[0] || '').replace(/\s+/g, ' ').trim()
  return highlight(fallback.slice(0, 84)) + (fallback.length > 84 ? '…' : '')
}

const examples = [
  { label: '指导案例237号', keyword: '指导案例237号' },
  { label: '民法典第577条', lawArticle: '民法典第577条' },
  { label: '买卖合同纠纷', keyword: '买卖合同' },
  { label: '交通事故赔偿', keyword: '交通事故' },
  { label: '知识产权', keyword: '知识产权' },
  { label: '租赁合同', keyword: '租赁合同' },
  { label: '劳动合同争议', keyword: '劳动合同' },
  { label: '北京市法院案例', keyword: '', courtName: '北京' },
]

function switchCollection(index) {
  if (index === isIndex.value) return
  const text = index ? keyword.value.trim() : route.query.keyword
  const sameSearch = (text || '') === (appliedFilters.value.keyword || '')
  const query = index ? { view: 'links' } : sameSearch ? searchQuery(appliedFilters.value, page.value, searchFields) : {}
  if (typeof text === 'string' && text) query.keyword = text
  if (returnToLaw.value) query.fromLaw = returnToLaw.value
  return router.push({ query })
}

function changeSort(value) {
  sort.value = searchFields.sort.includes(value) ? value : 'relevance'
  page.value = 1
  const filters = { ...appliedFilters.value }
  if (sort.value === 'relevance') delete filters.sort
  else filters.sort = sort.value
  appliedFilters.value = filters
  return loadResults()
}

function applyExample(ex) {
  sort.value = ex.sort || 'relevance'
  keyword.value = ex.keyword || ''
  causeName.value = ex.causeName || ''
  courtName.value = ex.courtName || ''
  caseYear.value = ex.caseYear || ''
  lawArticle.value = ex.lawArticle || ''
  sourceType.value = ex.sourceType || ''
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
    ...(sourceType.value ? { sourceType: sourceType.value } : {}),
    ...(sort.value === 'relevance' ? {} : { sort: sort.value }),
  }
  return loadResults()
}

async function loadResults(syncUrl = true) {
  const version = ++searchVersion
  if (syncUrl) syncSearchQuery()
  loading.value = true
  loadError.value = false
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
    loadError.value = true
    cases.value = []
    total.value = 0
  } finally {
    if (version === searchVersion) loading.value = false
  }
}

function retryList() {
  loadStats()
  return loadResults()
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

const filterLabels = { causeName: '案由', courtName: '法院', caseYear: '年份', keyword: '关键词', lawArticle: '法条', courtLevel: '法院层级', sourceType: '案例来源' }
const courtLevelLabels = { BASE: '基层法院', INTERMEDIATE: '中级法院', HIGH: '高级法院', SUPREME: '最高法院' }

/** 使用已提交条件渲染标签，编辑中的输入不影响现有结果。 */
const activeFilters = computed(() => {
  const out = []
  const fields = Object.keys(filterLabels).map(field => ({ field, value: appliedFilters.value[field] }))
  for (const { field, value } of fields) {
    if (value) out.push({ field, label: filterLabels[field], value: field === 'courtLevel' ? courtLevelLabels[value] || value : field === 'sourceType' ? sourceLabels[value] : value })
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
  else if (field === 'sourceType') sourceType.value = ''
  return search()
}

function clearAllFilters() {
  sort.value = 'relevance'
  causeName.value = ''
  courtName.value = ''
  caseYear.value = ''
  keyword.value = ''
  lawArticle.value = ''
  courtLevel.value = ''
  sourceType.value = ''
  return search()
}

function syncSearchQuery() {
  const query = searchQuery(appliedFilters.value, page.value, searchFields)
  const state = readSearchState(route.query, searchFields)
  if (JSON.stringify(query) !== JSON.stringify(searchQuery(state.filters, state.page, searchFields))) {
    if (returnToLaw.value && query.lawArticle === route.query.lawArticle) query.fromLaw = returnToLaw.value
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
  sourceType.value = state.filters.sourceType || ''
  sort.value = state.filters.sort || 'relevance'
  courtLevel.value = state.filters.courtLevel || ''
  return true
}

watch(() => route.query, (_, previous) => {
  if (isIndex.value) {
    ++searchVersion
    ++detailVersion
    loading.value = false
    detailVisible.value = false
    return
  }
  if (restoreSearchQuery() || previous?.view === 'links') return loadResults(false)
})

onMounted(() => {
  loadStats()
  if (isIndex.value) return
  if (typeof route.query.open === 'string' && /^[1-9][0-9]{0,14}$/.test(route.query.open)) {
    showDetail({id:route.query.open})
  }
  restoreSearchQuery()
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


</script>

<style scoped>
.collection-switch { display: flex; width: fit-content; max-width: 100%; margin: 0 0 16px; gap: 4px; background: #e6efec; padding: 4px; border-radius: 11px; }
.collection-switch button { border: 0; border-radius: 8px; background: transparent; color: #4d6860; padding: 9px 16px; cursor: pointer; font-weight: 600; font-size: 14px; }
.collection-switch button[aria-pressed=true] { background: #fff; color: #006a58; box-shadow: 0 1px 5px #103b3020; }
.collection-switch span { font-size: 12px; margin-left: 5px; font-variant-numeric: tabular-nums; }
.law-return { display: flex; flex-wrap: wrap; align-items: center; gap: 5px 14px; font-size: 13px; margin: 0 0 12px; color: #596c69; }
.result-order { display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 8px; margin: 10px 0; font-size: 13px; color: #4a6963; }
.result-order select { color: var(--deep); background: white; padding: 6px 8px; border: 1px solid #d6e4e0; border-radius: 6px; margin-left: 5px; }
@media(max-width: 520px) {
  .collection-switch { width: 100%; box-sizing: border-box; }
  .collection-switch button { flex: 1 1 auto; font-size: 13px; padding: 9px 3px; }
  .collection-switch span { margin-left: 2px; }
}
.full-text, .analysis { margin-top: 20px; background: var(--paper); padding: 14px 16px; border-radius: 10px; }
.full-text summary { cursor: pointer; color: var(--green); }
.full-text p, .analysis p { white-space: pre-wrap; line-height: 1.75; margin: 10px 0; }
.analysis strong { display: block; }
.case-search { max-width: 1200px; margin: 0 auto; padding: 24px 20px; }
.case-table { margin-top: 16px; border: 1px solid var(--line); border-radius: 10px; }
.case-table :deep(.el-table__row) { cursor: pointer; }
.case-table :deep(.el-table__cell) { padding: 14px 4px; }
.case-table :deep(th.el-table__cell) { color: #49635e; padding: 8px 4px; background: #eef5f3; }
.case-title { background: none; border: 0; padding: 0; text-align: left; color: var(--deep); font-size: 14px; font-weight: 600; line-height: 1.6; cursor: pointer; }
.case-title:hover { color: var(--green); text-decoration: underline; }
.case-year, .case-labels { font-size: 12px; color: #677b77; margin-top: 5px; }
.case-labels, .case-meta { display: flex; flex-wrap: wrap; gap: 5px 10px; align-items: center; }
.case-meta { margin: 12px 0; color: #526660; font-size: 13px; }
.entry-id { font: 600 14px monospace; width: 19ch; border: 0; color: #086c5e; background: transparent; }
.case-meta a { color: var(--green); font-weight: 600; text-decoration: underline; }
.case-tags { font-size: 13px; line-height: 1.7; color: #5b716c; }
.source-badge { display: inline-block; color: var(--green); background: #e4f3ef; border-radius: 4px; padding: 2px 7px; font-size: 12px; line-height: 1.55; white-space: nowrap; }
.source-badge.demo { color: #905916; background: #fff2d8; }
.case-points { margin: 16px 0; padding: 15px 18px; background: #f2f8f6; border-radius: 9px; }
.case-points .case-body { margin-bottom: 0; }
.case-body { white-space: pre-wrap; color: #354642; margin: 8px 0 18px; line-height: 1.85; overflow-wrap: anywhere; }
.case-search h4 { margin: 0; color: var(--deep); }
.fzt-heading h3 { line-height: 1.6; margin: 0; color: var(--deep); }
.stats-more { padding: 4px 0; margin-top: 5px; font-size: 12px; cursor: pointer; color: #d7f4e9; border: 0; background: none; text-decoration: underline; }
@media (min-width: 761px) {
  .case-search .stats-panel { display: grid; grid-template-columns: 112px 1.15fr 1.1fr 1fr; gap: 18px; padding: 18px 20px; }
  .case-search .stats-total { min-width: 0; align-self: center; }
  .case-search .stats-chips { gap: 6px; }
  .case-search .chip { text-align: left; font-size: 12px; line-height: 1.35; padding: 4px 8px; }
  .case-form { display: grid; grid-template-columns: 1.25fr 1fr 1fr .9fr .6fr 82px; gap: 12px; }
  .case-form .fld-keyword { grid-column: 1 / 4; }
  .case-form .fld-law { grid-area: 2 / 1 / 3 / 3; }
  .case-form .fld-btn { grid-area: 1 / 6; }
  .case-form .fld-sm { grid-area: 2 / 4 / 3 / 6; }
  .case-form .fld-m:not(.fld-law) { grid-area: 2 / 3; }
  .case-form :deep(.el-form-item) { margin: 0; min-width: 0; }
  .case-search .case-form :deep(.el-input), .case-search .case-form :deep(.el-select), .case-form .el-button { width: 100%; }
}
@media (min-width: 1100px) {
  .case-form { grid-template-columns: minmax(210px,2.2fr) 1fr 1fr 112px minmax(175px,1.5fr) 80px 76px; gap: 9px; }
  .case-form .fld-keyword, .case-form .fld-btn, .case-form .fld-m:not(.fld-law), .case-form .fld-law, .case-form .fld-sm { grid-area: auto; }
}
.source-tabs { display: flex; gap: 7px; flex-wrap: wrap; margin: 16px 0; }
.source-tabs button { font: inherit; font-size: 13px; border: 1px solid #dce7e4; color: #365b56; background: #fff; border-radius: 7px; padding: 8px 12px; cursor: pointer; }
.source-tabs button span { font-size: 12px; margin-left: 7px; font-variant-numeric: tabular-nums; }
.source-tabs button:hover { border-color: #0b7669; }
.source-tabs button[aria-pressed="true"] { background: #086c5e; color: #fff; border-color: #086c5e; }
@media (max-width: 760px) {
  .source-tabs { display: grid; grid-template-columns: repeat(2, minmax(0,1fr)); }

  .source-tabs button { font-size: 12px; padding: 8px 1px; }
  .source-tabs button span { margin-left: 3px; }
}
.page-header { margin-bottom: 16px; }
.page-header h2, .page-header p { margin: 0 0 4px; }
.page-header p { font-size: 14px; }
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
.m-card-meta { display: flex; align-items: center; flex-wrap: wrap; gap: 4px 9px; margin: 8px 0 6px; color: #888; font-size: 12px; }
.m-snippet { font-size: 13px; color: #444; line-height: 1.6; display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden; }

.stats-toggle { width: 100%; border: 0; border-radius: 12px; padding: 14px 16px; display: flex; justify-content: space-between; align-items: center; background: var(--deep); color: white; font-size: 13px; margin-bottom: 14px; }
.stats-toggle small { display: block; text-align: left; margin-top: 3px; color: #d5efea; }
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
.ref-no:disabled { color: #748581; border-color: #ccd5d3; cursor: default; }
.ref-no:hover:not(:disabled) { background: var(--green); color: #fff; }
.ref-main { min-width: 0; }
.ref-law { font-size: 12px; color: #666; margin-bottom: 4px; }
.ref-content { font-size: 13px; color: #333; line-height: 1.7; display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden; }
@media (max-width: 760px) {
  .case-search .fzt-heading { display: flex; align-items: flex-start; flex-direction: column; }
  .case-search .fzt-heading h3 { font-size: 16px; }
  .case-points, .ref-block { padding: 12px; }
  .ref-item { flex-wrap: wrap; }
  .ref-item .ref-no { min-width: auto; }
  .ref-item .ref-main { flex: 1 1 135px; }
  .ref-main :deep(.el-tag) { white-space: normal; height: auto; line-height: 1.5; }
}
</style>
