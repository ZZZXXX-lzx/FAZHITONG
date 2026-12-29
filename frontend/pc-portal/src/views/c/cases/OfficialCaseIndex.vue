<template>
  <section class="official-index" aria-label="官方原文索引">
    <div class="index-head">
      <h3>在法院、检察院公开目录中查找</h3>
      <p>按标题和发布年份检索，点标题阅读官方原文。一条链接可能包含多篇案例，链接数与站内案例数分开统计。</p>
      <form class="index-form" @submit.prevent="submit()">
        <el-input v-model="keyword" aria-label="官方原文标题" placeholder="输入标题关键词，多个词用空格分隔"
          clearable maxlength="256" @clear="submit()" />
        <el-input v-model="year" aria-label="索引发布年份" inputmode="numeric" placeholder="发布年份" maxlength="4"
          clearable @clear="submit()" />
        <select v-model="coverage" aria-label="原文收录类型" @change="submit()">
          <option value="">全部收录类型</option>
          <option v-for="(label,key) in coverages" :key="key" :value="key">{{ label }}</option>
        </select>
        <el-button native-type="submit" type="primary">检索原文</el-button>
      </form>
      <div class="index-options" role="group" aria-label="按发布来源筛选">
        <button type="button" :aria-pressed="!feed" @click="submit('')">全部来源</button>
        <button v-for="(name, key) in names" :key="key" type="button" :aria-pressed="feed === key"
          @click="submit(key)">{{ name }}<span v-if="counts">{{ counts[key] || 0 }}</span></button>
      </div>
      <div v-if="invalidYear" class="year-error" role="alert">请输入四位发布年份</div>
    </div>
    <div class="index-results" v-loading="busy">
      <div class="index-summary" role="status">
        <span v-if="!failure">{{ busy ? '正在检索…' : '找到 ' + total + ' 条原文链接' }}</span>
        <el-button v-if="submitted.keyword || submitted.year || submitted.coverage || feed" link type="primary" @click="clear">清除筛选</el-button>
      </div>
      <el-empty v-if="failure" description="原文索引暂时加载失败">
        <el-button type="primary" plain @click="load">重试</el-button>
      </el-empty>
      <el-empty v-else-if="!busy && !items.length" description="没有找到匹配标题，可尝试缩短关键词或清除年份" />
      <ul v-else>
        <li v-for="item of items" :key="item.sourceUrl">
          <div class="index-meta">
            <span>{{ names[item.feed] }}</span>
            <time :datetime="item.publishedOn">{{ item.publishedOn }}</time>
            <small v-if="item.coverage === 'TOPIC_PRACTICE'" class="topic-tag">已收法院实务专题</small>
            <small v-else-if="item.coverage === 'TOPIC_IP'" class="topic-tag">已收知识产权专题</small>
            <small v-else-if="item.coverage === 'ORIGINAL'">仅有原文 · 未拆分成站内案例</small>
            <small v-else-if="item.coverage === 'UNLINKED'">仅有原文 · 暂无直接关联</small>
            <small v-if="item.linkedCount">关联 {{ item.linkedCount }} 篇站内案例</small>
          </div>
          <a v-if="safeUrl(item)" :href="item.sourceUrl" target="_blank" rel="noopener noreferrer">
            <span v-html="highlight(item.title, terms)"></span>
            <small>查看原文 ↗</small>
          </a>
          <span v-else>{{ item.title }}（链接待核对）</span>
          <router-link v-if="topicTarget(item)" class="topic-link" :to="topicTarget(item)">
            {{ item.coverage === 'TOPIC_PRACTICE' ? '在法院实务专题中查阅 →' : '在知识产权专题中查阅 →' }}
          </router-link>
          <IndexedCases v-if="item.coverage === 'INDEXED' && item.linkedCount > 0 && safeUrl(item)" :source-url="item.sourceUrl" />
        </li>
      </ul>
      <el-pagination v-if="total > size" background layout="prev, pager, next" :pager-count="5" :total="total"
        :page-size="size" :current-page="page" @current-change="changePage" />
    </div>
  </section>
</template>

<script setup>
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { caseApi } from '@/api'
import IndexedCases from './IndexedCases.vue'
import { highlight } from '@/utils/highlight'
import { readSearchState, searchQuery, regulationReturnPath } from '@/utils/searchQuery'

defineProps({ counts: Object })
const route = useRoute()
const router = useRouter()
const names = {
  jiangsu: '江苏法院网', ipc: '最高法知产法庭',
  court: '最高法典型案例', guidance: '最高法指导性案例',
  spp: '最高检典型案例', procuratorial: '最高检指导性案例',
}
const coverages = {
  batch: '全部发布批次', practice: '法院实务专题', ip: '知识产权专题',
  original: '仅有批次原文', listed: '单篇原文链接',
}
const fields = { keyword: null, feed: Object.keys(names), year: null, coverage: Object.keys(coverages) }
const coverage = ref('')
const keyword = ref(''), year = ref(''), feed = ref('')
const submitted = ref({}), page = ref(1), items = ref([]), total = ref(0)
const failure = ref(false), busy = ref(false), invalidYear = ref(false)
const size = 15
let version = 0
const terms = computed(() => (submitted.value.keyword || '').split(/[\s,，、;；]+/).filter(Boolean))

function safeUrl({ sourceUrl, feed }) {
  if (feed === 'court') return /^https:\/\/www\.court\.gov\.cn\/zixun\/xiangqing\/\d+\.html$/.test(sourceUrl)
  if (feed === 'guidance') return /^https:\/\/www\.court\.gov\.cn\/shenpan\/xiangqing\/\d+\.html$/.test(sourceUrl)
  if (feed === 'spp' || feed === 'procuratorial') {
    return /^https:\/\/www\.spp\.gov\.cn\/([a-z0-9_]+\/){1,4}\d{6}\/t\d{8}_\d+\.shtml$/.test(sourceUrl)
  }
  if (feed === 'jiangsu') return /^https:\/\/www\.jsfy\.gov\.cn\/article\/[0-9]+\.html$/.test(sourceUrl)
  return feed === 'ipc' && /^https:\/\/ipc\.court\.gov\.cn\/zh-cn\/news\/view-[0-9]+\.html$/.test(sourceUrl)
}
function topicTarget(item) {
  if (!safeUrl(item)) return null
  if (item.coverage === 'TOPIC_PRACTICE') return { path: '/cases', query: { ...route.query, topic: 'practice', batch: item.sourceUrl } }
  if (item.coverage === 'TOPIC_IP') return { path: '/cases', query: { ...route.query, topic: 'ip', batch: item.sourceUrl } }
  return null
}
function navigate(filters, number) {
  const query = { view: 'links', ...searchQuery(filters, number, fields) }
  const back = regulationReturnPath(route.query.fromLaw)
  if (back) query.fromLaw = back
  if (router.resolve({ query }).fullPath === route.fullPath) return load()
  return router.replace({ query })
}
function submit(source = feed.value) {
  invalidYear.value = !!year.value && !/^[12]\d{3}$/.test(year.value.trim())
  if (!invalidYear.value) return navigate({ keyword: keyword.value.trim(), year: year.value.trim(), feed: source, coverage: coverage.value }, 1)
}
function clear() {
  keyword.value = year.value = coverage.value = ''
  return submit('')
}
function changePage(next) {
  if (next !== page.value) return navigate(submitted.value, next)
}
async function load() {
  const current = ++version
  const state = readSearchState(route.query, fields)
  submitted.value = state.filters
  feed.value = state.filters.feed || ''
  keyword.value = state.filters.keyword || ''
  year.value = state.filters.year || ''
  coverage.value = state.filters.coverage || ''
  page.value = state.page
  busy.value = true
  failure.value = false
  invalidYear.value = false
  try {
    const data = await caseApi.links({ ...submitted.value, page: page.value, size })
    if (current !== version || route.query.view !== 'links') return
    const last = Math.max(1, Math.ceil((data.total || 0) / size))
    if (page.value > last) return navigate(submitted.value, last)
    items.value = data.list || []
    total.value = data.total || 0
  } catch {
    if (current !== version) return
    failure.value = true
    items.value = []
    total.value = 0
  } finally {
    if (current === version) busy.value = false
  }
}
// Opening a topic preserves the applied filters, active page and expanded batch.
watch(() => JSON.stringify(readSearchState(route.query, fields)),
  () => { if (route.query.view === 'links') load() }, { immediate: true })
</script>

<style scoped>
.official-index { color: #183c35; }
.index-head { background: linear-gradient(115deg,#103e36,#08786a); color: white; padding: 24px; border-radius: 14px; }
.index-head h3 { margin: 0 0 7px; font-size: 20px; }
.index-head p { line-height: 1.7; margin: 0 0 16px; font-size: 13px; color: #dcf6ee; }
.index-form { display: grid; grid-template-columns: minmax(0,1fr) 120px 148px auto; gap: 10px; max-width: 960px; }
.index-form select { width:100%; min-width:0; height:32px; padding:0 8px; color:#214940; background:#fff; border:1px solid #d5e5df; border-radius:4px; font-size:14px; cursor:pointer; }
.index-form :deep(.el-button) { background: #d8f7eb; color: #074d42; border-color: transparent; font-weight: 650; }
.index-form :deep(.el-button:hover) { background: #fff; }
.index-options { display: flex; flex-wrap: wrap; gap: 7px; margin-top: 15px; }
.index-options button { border: 1px solid #ffffff4d; border-radius: 20px; background: transparent; color: white; padding: 7px 12px; cursor: pointer; }
.index-options button[aria-pressed=true], .index-options button:hover { background: white; color: #115a4e; }
.index-options span { margin-left: 7px; font-variant-numeric: tabular-nums; }
.year-error { font-size: 13px; margin-top: 8px; color: #ffe2a8; }
.index-results { margin-top: 14px; padding: 0 22px 16px; background: #fff; border: 1px solid #e2ebe7; border-radius: 14px; }
.index-summary { display: flex; align-items: center; gap: 12px; min-height: 46px; font-size: 13px; color: #536962; }
ul { padding: 0; margin: 0; list-style: none; }
li { padding: 16px 0; border-top: 1px solid #e7eeec; }
.index-meta { display: flex; flex-wrap: wrap; align-items: center; gap: 12px; color: #5e736e; font-size: 12px; }
.index-meta small { color:#885814; font-size:12px; }
.index-meta small.topic-tag { color:#096557; background:#dff4ee; padding:2px 7px; border-radius:4px; font-weight:600; }
.topic-link { display:inline-block; margin-top:8px; font-size:13px; color:#096557; font-weight:600; }
.index-meta span { color: #096557; background: #ebf6f3; padding: 3px 7px; border-radius: 4px; }
a { display: flex; justify-content: space-between; align-items: baseline; gap: 15px; margin-top: 7px; color: #183c35; text-decoration: none; font-weight: 600; line-height: 1.65; }
a:hover span { text-decoration: underline; }
a small { flex: none; font-size: 13px; color: #007564; }
a :deep(mark) { background: #ffeca9; color: #7a4500; }
.el-pagination { justify-content: center; margin-top: 12px; }
@media (max-width: 760px) {
  .index-head, .index-results { padding: 14px; }
  .index-form { grid-template-columns: minmax(0,1fr) minmax(0,1.35fr); }
  .index-form > :first-child, .index-form > :last-child { grid-column: 1 / -1; }
  .index-options button { padding: 6px 9px; font-size: 12px; }
  .index-results { padding-top: 0; }
  a { display: block; font-size: 15px; }
  a small { margin-left: 7px; white-space: nowrap; }
  .el-pagination { --el-pagination-button-width: 28px; }
}
</style>
