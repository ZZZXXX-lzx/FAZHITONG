<template>
  <section ref="panel" class="reviews" aria-label="待复核原文" :aria-busy="loading">
    <h4>待复核原文</h4>
    <p>
      以下记录需要人工核对。可能是旧格式文件、扫描件、条号不连续或正文无法拆分。点标题查看官方原文，核对前不计入新增资料。
    </p>
    <form @submit.prevent="search">
      <label
        >资料来源
        <select v-model="feed" @change="search">
          <option value="">全部来源</option>
          <option v-for="key in sources" :key="key" :value="key">
            {{ names[key] || key }}（{{ result?.counts[key] || 0 }}）
          </option>
        </select>
      </label>
      <label class="keyword"
        >原文标题
        <input v-model="input" type="search" maxlength="128" placeholder="按标题关键词查找" />
      </label>
      <el-button native-type="submit" type="primary" :loading="loading">查找原文</el-button>
      <el-button @click="reset">重置筛选</el-button>
    </form>
    <div v-if="failed" role="alert">
      待复核列表暂时无法读取。 <el-button link type="primary" @click="load(lastPage)">重试</el-button>
    </div>
    <p v-else-if="loading" role="status">正在读取待复核原文…</p>
    <template v-else-if="result">
      <div class="meta">
        <b role="status">匹配 {{ result.total }} 项</b>
        <span v-if="result.total">第 {{ result.page }} / {{ result.pages }} 页</span>
        <el-button link type="primary" @click="load(result.page)">刷新复核列表</el-button>
      </div>
      <p v-if="!result.total">没有符合条件的记录。可清空关键词或查看其他来源。</p>
      <ol v-else :start="(result.page - 1) * result.size + 1">
        <li v-for="row in result.items" :key="row.sourceUrl">
          <a v-if="official(row.sourceUrl)" :href="row.sourceUrl" target="_blank" rel="noopener noreferrer"
            >{{ row.title }} ↗</a
          >
          <span v-else>{{ row.title }}（无可用官方链接）</span>
          <small>{{ names[row.feed] || row.feed }} · 最近检查 {{ row.checkedAt }}</small>
        </li>
      </ol>
      <div v-if="result.pages > 1" class="pager">
        <el-pagination
          small
          :pager-count="5"
          layout="prev, pager, next"
          :page-size="result.size"
          :current-page="result.page"
          :total="result.total"
          @current-change="go"
        />
      </div>
    </template>
  </section>
</template>

<script setup>
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { libraryApi } from '@/api'

const props = defineProps({ names: Object, version: String })
const panel = ref()
const feed = ref(''),
  input = ref(''),
  keyword = ref('')
const result = ref(null),
  loading = ref(false),
  failed = ref(false),
  lastPage = ref(1)
const sources = computed(() => [
  ...new Set([...Object.keys(props.names), ...Object.keys(result.value?.counts || {})]),
])
const hosts = new Set([
  'www.court.gov.cn',
  'www.spp.gov.cn',
  'flk.npc.gov.cn',
  'www.cac.gov.cn',
  'treaty.mfa.gov.cn',
  'www.jsfy.gov.cn',
  'ipc.court.gov.cn',
])
function official(url) {
  try {
    const u = new URL(url)
    return u.protocol === 'https:' && !u.username && !u.password && !u.port && hosts.has(u.hostname)
  } catch {
    return false
  }
}
let sequence = 0
async function load(page) {
  const id = ++sequence
  lastPage.value = page
  loading.value = true
  failed.value = false
  try {
    const data = await libraryApi.reviews({ feed: feed.value, keyword: keyword.value, page })
    if (id === sequence) result.value = data
  } catch {
    if (id === sequence) failed.value = true
  } finally {
    if (id === sequence) loading.value = false
  }
}
function search() {
  keyword.value = input.value.trim()
  load(1)
}
function reset() {
  input.value = feed.value = ''
  search()
}
function go(page) {
  if (page === result.value.page) return
  load(page)
  panel.value?.scrollIntoView({ block: 'start' })
}
watch(
  () => props.version,
  () => load(loading.value ? lastPage.value : result.value?.page || 1),
  { immediate: true },
)
onBeforeUnmount(() => {
  sequence++
})
</script>

<style scoped>
.reviews {
  margin-top: 14px;
  padding: 16px;
  background: white;
  border-radius: 8px;
  border: 1px solid #d5e8e5;
  font-size: 14px;
  scroll-margin-top: 88px;
}
h4 {
  margin: 0;
  font-size: 16px;
}
p,
small {
  color: #526b65;
  line-height: 1.6;
  font-size: 13px;
}
.meta,
form {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}
form {
  align-items: flex-end;
  margin: 12px 0;
}
form .el-button {
  margin: 0;
}
label {
  display: grid;
  gap: 5px;
  max-width: 100%;
}
select,
input {
  min-width: 0;
  height: 32px;
  max-width: 100%;
  border: 1px solid #b6cfc9;
  border-radius: 5px;
  background: white;
  color: #264d46;
  padding: 4px 8px;
  font: inherit;
}
.keyword {
  flex: 1 1 230px;
}
ol {
  margin: 8px 0;
  padding-left: 34px;
  line-height: 1.6;
}
li {
  padding: 8px 0;
  border-top: 1px solid #e1ebe6;
  overflow-wrap: anywhere;
}
a {
  color: #076455;
  text-underline-offset: 3px;
}
small {
  display: block;
}
.pager {
  display: flex;
  justify-content: center;
  overflow-x: auto;
}
</style>
