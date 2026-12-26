<template>
  <section :class="{ 'template-page': !embedded }">
    <div v-if="!embedded" class="fzt-heading">
      <div><h1>文书模板库</h1><p>选择模板，填写信息后下载 Word 文档。</p></div>
      <router-link to="/documents">前往文书中心 →</router-link>
    </div>
    <form class="filters" @submit.prevent="search(1)">
      <el-input v-model="keyword" placeholder="搜索文书模板" aria-label="搜索文书模板"
        :prefix-icon="Search" clearable maxlength="128" @input="queueSearch" />
      <el-select v-model="category" placeholder="全部分类" aria-label="文书分类" clearable @change="search(1)">
        <el-option label="全部分类" value="" />
        <el-option v-for="item in categories" :key="item.code" :value="item.code" :label="item.name" />
      </el-select>
      <el-button type="primary" native-type="submit">搜索</el-button>
      <span v-if="!failed && !loading" class="fzt-sub" aria-live="polite">共 {{ total }} 个模板</span>
    </form>

    <div v-loading="loading" class="results">
      <el-empty v-if="failed" description="模板加载失败">
        <el-button @click="load">重试</el-button>
      </el-empty>
      <div v-else-if="templates.length" class="grid">
        <router-link v-for="tpl in templates" :key="tpl.id" :to="detailPath(tpl.id)" :aria-label="tpl.name" class="template-card">
          <div class="category"><el-icon :size="20"><Document /></el-icon>{{ tpl.category || '法律文书' }}</div>
          <h2>{{ tpl.name }}</h2>
          <p>{{ snippet(tpl.content) }}</p>
          <span>查看并填写 <el-icon><ArrowRight /></el-icon></span>
        </router-link>
      </div>
      <el-empty v-else-if="!loading" description="暂无匹配模板">
        <el-button v-if="keyword || category" @click="reset">清除筛选</el-button>
      </el-empty>
    </div>
    <el-pagination v-if="total > pageSize" layout="prev, pager, next" :pager-count="5" background
      :current-page="page" :page-size="pageSize" :total="total" @current-change="search" />
  </section>
</template>

<script setup>
import { ref, watch, onMounted, onUnmounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ArrowRight, Document, Search } from '@element-plus/icons-vue'
import { documentApi } from '@/api'
import { readSearchState, searchQuery } from '@/utils/searchQuery'

const props = defineProps({ embedded: Boolean })
const router = useRouter()
const route = useRoute()
const listPath = route.path
const fields = { keyword: null, category: null }
const pageSize = 12
const categories = ref([])
const keyword = ref('')
const category = ref('')
const page = ref(1)
const total = ref(0)
const templates = ref([])
const loading = ref(true)
const failed = ref(false)
let searchTimer
let sequence = 0

function detailPath(id) {
  const { filters, page } = readSearchState(route.query, fields)
  const query = searchQuery(filters, page, fields)
  if (!props.embedded) query.from = 'templates'
  return { path: `/documents/${id}`, query }
}

function snippet(text) {
  return (text || '').replace(/\$\{[^{}]+\}|\{\{[^{}]+\}\}/g, '____').trim().slice(0, 90)
}

async function load() {
  clearTimeout(searchTimer)
  if (route.path !== listPath || route.query.mode === 'records' && props.embedded) return
  const request = ++sequence
  const state = readSearchState(route.query, fields)
  page.value = state.page
  keyword.value = state.filters.keyword || ''
  category.value = state.filters.category || ''
  loading.value = true
  failed.value = false
  try {
    const data = await documentApi.templates({ ...state.filters, page: page.value, size: pageSize })
    if (request !== sequence) return
    templates.value = data.list
    total.value = data.total
    if (page.value > 1 && !data.list.length) search(1)
  } catch {
    if (request === sequence) { failed.value = true; total.value = 0 }
  } finally {
    if (request === sequence) loading.value = false
  }
}

function search(target) {
  clearTimeout(searchTimer)
  const query = searchQuery({ keyword: keyword.value.trim(), category: category.value }, target, fields)
  const to = { path: listPath, query }
  if (router.resolve(to).fullPath === route.fullPath) load()
  else router.replace(to)
}

function queueSearch() {
  clearTimeout(searchTimer)
  searchTimer = setTimeout(() => search(1), 300)
}

function reset() {
  keyword.value = ''
  category.value = ''
  search(1)
}

watch(() => route.fullPath, load, { immediate: true })
onMounted(async () => {
  try { categories.value = await documentApi.categories() }
  catch { /* 分类暂不可用时仍可按名称搜索。 */ }
})
onUnmounted(() => { clearTimeout(searchTimer); sequence++ })
</script>

<style scoped>
.template-page { width: min(1200px, calc(100% - 36px)); margin: 32px auto; }
.filters { display: flex; align-items: center; gap: 12px; margin-bottom: 18px; flex-wrap: wrap; }
.el-input { width: 330px; }
.el-select { width: 185px; }
.filters span { margin-left: auto; }
.results { min-height: 220px; }
.grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 255px), 1fr)); gap: 16px; }
.template-card { background: white; border: 1px solid var(--line); border-radius: 13px; padding: 19px; display: flex; flex-direction: column; overflow-wrap: anywhere; }
.template-card:hover { border-color: var(--el-color-primary-light-5); box-shadow: var(--el-box-shadow-light); }
.category, .template-card span { display: flex; align-items: center; gap: 7px; font-size: 13px; }
.category { color: var(--gold); }
.template-card h2 { font-size: 17px; color: var(--ink); margin: 10px 0 5px; }
.template-card p { font-size: 13px; color: var(--muted); margin-bottom: 15px; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
.template-card span { margin-top: auto; justify-content: space-between; }
.el-pagination { margin-top: 22px; }
@media(max-width: 735px) {
  .filters { gap: 9px; }
  .el-input { width: 100%; }
  .el-select { width: 42%; }
  .grid { gap: 10px; }
  .template-card { padding: 14px; }
}
</style>
