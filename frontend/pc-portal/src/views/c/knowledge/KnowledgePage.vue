<template>
  <div class="knowledge-page">
    <div class="page-header">
      <h2>法律知识库</h2>
      <p>专业法律知识文章，助您了解法律常识与实务要点</p>
    </div>

    <div class="search-bar">
      <el-input
        v-model="keyword"
        placeholder="搜索文章标题、关键词"
        clearable
        class="keyword"
        aria-label="搜索文章标题、关键词"
        @clear="search"
        @keyup.enter="search"
      >
        <template #append>
          <el-button @click="search">搜索</el-button>
        </template>
      </el-input>
      <div class="sort-tabs">
        <button type="button" :aria-pressed="sort === 'latest'" @click="setSort('latest')">最新</button>
        <button type="button" :aria-pressed="sort === 'hot'" @click="setSort('hot')">最热</button>
      </div>
    </div>

    <div class="content-wrapper">
      <aside class="category-aside" aria-label="文章分类">
        <button type="button" :aria-pressed="!activeCategory" @click="setCategory('')">
          <el-icon><Files /></el-icon> 全部文章
        </button>
        <button v-for="cat in categories" :key="cat.id" type="button"
          :aria-pressed="activeCategory === String(cat.id)" @click="setCategory(String(cat.id))">
          {{ cat.name }}
        </button>
        <div v-if="categoryFailed" role="alert">
          分类加载失败 <el-button text type="primary" @click="fetchCategories">重试</el-button>
        </div>
      </aside>

      <div class="article-list" v-loading="loading">
        <router-link v-for="article in articles" :key="article.id" class="article-link"
          :to="{ name: 'KnowledgeDetail', params: { id: article.id }, query: state.query }">
          <el-card class="article-card" shadow="hover">
            <div class="article-title">{{ article.title }}</div>
            <div class="article-summary">{{ article.summary }}</div>
            <div class="article-meta">
              <div class="article-tags">
                <el-tag
                  v-for="tag in parseTags(article.tags)"
                  :key="tag"
                  size="small"
                  type="info"
                  effect="plain"
                >
                  {{ tag }}
                </el-tag>
              </div>
              <div class="article-stats">
                <span class="stat-item">
                  <el-icon><View /></el-icon>
                  {{ article.viewCount || 0 }} 浏览
                </span>
                <span class="stat-time">{{ formatTime(article.createTime) }}</span>
              </div>
            </div>
          </el-card>
        </router-link>

        <div v-if="error" role="alert" class="error">
          文章加载失败 <el-button type="primary" plain @click="reload">重试</el-button>
        </div>
        <el-empty v-else-if="!loading && !articles.length" :description="state.filters.keyword ? '没有匹配的文章' : '暂无文章'" />

        <el-pagination
          v-if="total > size"
          :pager-count="5"
          background
          layout="prev, pager, next"
          :total="total"
          :page-size="size"
          :current-page="page"
          @current-change="onPageChange"
          style="margin-top: 20px; text-align: center"
        />
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, onMounted, computed, watch } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import { Files, View } from '@element-plus/icons-vue'
import { knowledgeApi } from '@/api'
import { usePagedQuery } from '@/composables/usePagedQuery'
import { knowledgeSearchState } from '@/utils/searchQuery'

const router = useRouter()
const route = useRoute()
const state = computed(() => knowledgeSearchState(route.query))
const sort = computed(() => state.value.filters.sort || 'latest')
const activeCategory = computed(() => state.value.filters.categoryId)
const keyword = ref('')
const categories = ref([])
const categoryFailed = ref(false)
const { rows: articles, total, page, size, loading, error, load } = usePagedQuery(
  params => knowledgeApi.articles({ ...state.value.filters, ...params }), 12,
)

async function fetchCategories() {
  categoryFailed.value = false
  try {
    categories.value = await knowledgeApi.categories() || []
  } catch {
    categoryFailed.value = true
  }
}

async function reload() {
  if (route.name !== 'Knowledge') return
  const requested = state.value.page
  const result = await load(requested)
  if (result && requested !== page.value) {
    // Entries may have been withdrawn since this URL was last visited.
    const { query } = knowledgeSearchState({ ...state.value.filters, page: String(page.value) })
    router.replace({ name: 'Knowledge', query })
  }
}

function update(changes) {
  const { query } = knowledgeSearchState({ ...state.value.filters, ...changes })
  const target = { name: 'Knowledge', query }
  if (router.resolve(target).fullPath === route.fullPath) return reload()
  return router.push(target)
}

function search() {
  update({ keyword: keyword.value.trim() })
}
function setCategory(categoryId) {
  update({ categoryId })
}
function setSort(sort) {
  update({ sort })
}
function onPageChange(next) {
  update({ page: String(next) })
  document.querySelector('.article-list')?.scrollIntoView({ block: 'start' })
}

function parseTags(tags) {
  if (!tags) return []
  if (Array.isArray(tags)) return tags
  return String(tags).split(/[,，]/).map(t => t.trim()).filter(Boolean)
}

function formatTime(time) {
  if (!time) return ''
  if (typeof time === 'string') return time.replace('T', ' ').substring(0, 10)
  return String(time)
}

watch(() => route.fullPath, () => {
  keyword.value = state.value.filters.keyword || ''
  reload()
}, { immediate: true })
onMounted(fetchCategories)
</script>

<style scoped>
.knowledge-page {
  max-width: 1200px;
  margin: 0 auto;
  padding: 32px 20px;
}
.page-header {
  margin-bottom: 24px;
}
.page-header h2 {
  font-size: 24px;
  margin-bottom: 8px;
}
.page-header p {
  color: #666;
}
.search-bar {
  margin-bottom: 24px;
  display: flex;
  align-items: center;
  gap: 16px;
  flex-wrap: wrap;
}
.sort-tabs { display: flex; gap: 4px; background: #f2f3f5; border-radius: 8px; padding: 3px; }
.keyword { width: min(360px, 100%); }
.sort-tabs button { border: 0; background: transparent; font-size: 13px; padding: 5px 16px; border-radius: 6px; color: #555; cursor: pointer; transition: all .2s; }
.sort-tabs button[aria-pressed="true"] { background: #fff; color: var(--green); font-weight: 600; box-shadow: 0 1px 3px rgba(0,0,0,.08); }
.content-wrapper {
  display: flex;
  gap: 24px;
}
.category-aside {
  width: 220px;
  flex-shrink: 0;
  background: #fff;
  border-radius: 8px;
  align-self: flex-start;
  padding: 8px;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.category-aside button[aria-pressed] {
  display: flex; align-items: center; gap: 8px;
  padding: 12px; font-size: 14px; color: #344; background: transparent;
  border: none; border-radius: 6px; cursor: pointer;
}
.category-aside button[aria-pressed]:hover { background: #f2f6f5; }
.category-aside button[aria-pressed="true"] { background: #edf7f4; color: var(--green); font-weight: 600; }
.article-link { display: block; overflow-wrap: anywhere; }
.article-link:focus-visible { outline: 2px solid var(--green); }
.error { padding: 24px; text-align: center; }
.article-list {
  scroll-margin-top: 90px;
  min-height: 130px;
  flex: 1;
  min-width: 0;
}
.article-card {
  cursor: pointer;
  margin-bottom: 16px;
  transition: transform 0.2s;
}
.article-card:hover {
  transform: translateY(-2px);
}
.article-title {
  font-size: 18px;
  font-weight: 600;
  color: #1a1a2e;
  margin-bottom: 8px;
}
.article-summary {
  font-size: 14px;
  color: #666;
  line-height: 1.6;
  margin-bottom: 12px;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
.article-meta {
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}
.article-tags {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
}
.article-stats {
  display: flex;
  align-items: center;
  gap: 16px;
  font-size: 13px;
  color: #999;
}
.stat-item {
  display: flex;
  align-items: center;
  gap: 4px;
}
@media (max-width: 768px) {
  .content-wrapper {
    flex-direction: column;
  }
  .category-aside { width: 100%; flex-direction: row; flex-wrap: wrap; }
  .category-aside button[aria-pressed] { padding: 8px; }
  .knowledge-page { padding: 16px 12px; }
  .article-list { width: 100%; }
  .article-list :deep(.el-pagination.is-background .el-pager li),
  .article-list :deep(.el-pagination.is-background button) { margin: 0 2px; min-width: 28px; }
}
</style>
