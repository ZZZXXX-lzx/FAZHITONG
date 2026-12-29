<template>
  <div class="knowledge-detail" v-loading="loading">
    <template v-if="article">
      <el-card class="article-card">
        <div class="article-header">
          <h1 class="article-title">{{ article.title }}</h1>
          <div class="article-info">
            <span class="info-item" v-if="article.author">
              <el-icon><User /></el-icon>
              {{ article.author }}
            </span>
            <span class="info-item" v-if="article.source">
              <el-icon><Document /></el-icon>
              来源：{{ article.source }}
            </span>
            <span class="info-item">
              <el-icon><View /></el-icon>
              {{ article.viewCount || 0 }} 浏览
            </span>
            <span class="info-item" v-if="article.createTime">
              <el-icon><Clock /></el-icon>
              {{ formatTime(article.createTime) }}
            </span>
          </div>
          <div class="article-tags" v-if="parseTags(article.tags).length">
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
        </div>

        <el-divider />

        <div class="article-content">{{ article.content }}</div>
      </el-card>

      <section class="related-section" v-if="article.related?.length">
        <h3 class="section-title">相关推荐</h3>
        <div class="related-list">
          <router-link v-for="item in article.related" :key="item.id" :to="detailLink(item.id)">
            <el-card class="related-card" shadow="hover">
              <div class="related-title">{{ item.title }}</div>
              <div class="related-time">{{ formatTime(item.createTime) }}</div>
            </el-card>
          </router-link>
        </div>
      </section>

      <nav class="seq-nav" v-if="article.previous || article.next" aria-label="同类文章">
        <router-link v-if="article.previous" :to="detailLink(article.previous.id)" rel="prev">
          ← 上一篇：{{ article.previous.title }}
        </router-link>
        <router-link v-if="article.next" :to="detailLink(article.next.id)" rel="next">
          下一篇：{{ article.next.title }} →
        </router-link>
      </nav>
    </template>

    <el-empty v-else-if="!loading && missing" description="文章不存在或已下架" />
    <div v-else-if="!loading" role="alert" class="error">
      文章加载失败 <el-button type="primary" plain @click="fetchArticle(route.params.id)">重试</el-button>
    </div>
    <div v-if="!loading" class="back-btn">
      <router-link :to="{ name: 'Knowledge', query: listQuery }">返回知识库</router-link>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, watch, onBeforeUnmount } from 'vue'
import { useRoute } from 'vue-router'
import { User, Document, View, Clock } from '@element-plus/icons-vue'
import { knowledgeApi } from '@/api'
import { knowledgeSearchState } from '@/utils/searchQuery'

const route = useRoute()
const article = ref(null)
const loading = ref(false)
const missing = ref(false)
const listQuery = computed(() => knowledgeSearchState(route.query).query)
let request = 0

function detailLink(id) {
  return { name: 'KnowledgeDetail', params: { id }, query: listQuery.value }
}

async function fetchArticle(id) {
  const current = ++request
  article.value = null
  missing.value = !/^[1-9]\d*$/.test(id) || !Number.isSafeInteger(Number(id))
  loading.value = !missing.value
  if (missing.value) return
  try {
    const res = await knowledgeApi.getArticle(id)
    if (current === request) article.value = res
  } catch (error) {
    if (current === request) missing.value = error.response?.status === 404
  } finally {
    if (current === request) loading.value = false
  }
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

watch(() => route.params.id, id => {
  if (route.name === 'KnowledgeDetail') fetchArticle(id)
}, { immediate: true })
onBeforeUnmount(() => { request++ })
</script>

<style scoped>
.knowledge-detail {
  min-height: 220px;
  overflow-wrap: anywhere;
  max-width: 900px;
  margin: 0 auto;
  padding: 32px 20px;
}
.article-card {
  margin-bottom: 24px;
}
.article-title {
  font-size: 26px;
  font-weight: 700;
  color: #1a1a2e;
  line-height: 1.4;
  margin-bottom: 16px;
}
.article-info {
  display: flex;
  flex-wrap: wrap;
  gap: 20px;
  font-size: 13px;
  color: #999;
  margin-bottom: 12px;
}
.info-item {
  display: flex;
  align-items: center;
  gap: 4px;
}
.article-tags {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
}
.article-content {
  white-space: pre-wrap; overflow-wrap: anywhere;
  font-size: 16px;
  line-height: 1.8;
  color: #333;
}
.article-content :deep(p) {
  margin-bottom: 16px;
}
.article-content :deep(h2),
.article-content :deep(h3) {
  margin: 24px 0 12px;
  font-weight: 600;
}
.article-content :deep(img) {
  max-width: 100%;
  border-radius: 8px;
}
.related-section {
  margin-bottom: 24px;
}
.section-title {
  font-size: 18px;
  font-weight: 600;
  margin-bottom: 16px;
  color: #1a1a2e;
}
.related-list {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 16px;
}
.related-card {
  cursor: pointer;
  transition: transform 0.2s;
}
.related-card:hover {
  transform: translateY(-2px);
}
.related-title {
  font-size: 14px;
  font-weight: 500;
  color: #333;
  line-height: 1.5;
  margin-bottom: 8px;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
.related-time {
  font-size: 12px;
  color: #999;
}
.back-btn {
  text-align: center;
}
.seq-nav {
  display: flex;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
  margin-bottom: 16px;
}
.seq-nav a, .back-btn a {
  display: inline-block;
  border: 1px solid #ccdcd8;
  border-radius: 6px;
  background: white;
  padding: 10px 14px;
  color: var(--green);
}
.seq-nav a { max-width: 48%; }
.seq-nav a[rel="next"] { margin-left: auto; }
.seq-nav a:hover, .back-btn a:hover { background: #edf7f4; }
.error { padding: 24px; text-align: center; }
@media (max-width: 560px) {
  .seq-nav { flex-direction: column; align-items: stretch; }
  .seq-nav a { max-width: 100%; width: 100%; }
  .knowledge-detail { padding: 16px 12px; }
}
@media (max-width: 768px) {
  .related-list {
    grid-template-columns: 1fr;
  }
}
</style>
