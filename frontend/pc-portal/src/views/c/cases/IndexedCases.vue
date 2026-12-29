<template>
  <div class="batch">
    <button class="toggle" :aria-expanded="open" @click="toggle">
      {{ open ? '收起站内案例' : '查看站内案例' }}
    </button>
    <div v-if="open" class="inner" :aria-busy="busy">
      <span role="status" v-if="busy">正在查找本批案例…</span>
      <div v-else-if="failed" role="alert">读取失败，<button @click="load(page)">重新加载</button></div>
      <span v-else-if="!total" role="status">当前没有与此原文直接关联的在架案例，请查看官方原文。</span>
      <template v-else>
        <strong role="status">本批已关联 {{ total }} 篇站内案例</strong>
        <ol :start="(page - 1) * size + 1">
          <li v-for="row in list" :key="row.id">
            <router-link
              :to="{ path: '/case-insights', query: { id: row.id } }"
              target="_blank"
              rel="noopener noreferrer"
            >
              {{ row.title || row.causeName || '案例 #' + row.id }} ↗
            </router-link>
          </li>
        </ol>
        <div v-if="total > size" class="pager">
          <button :disabled="page === 1" @click="load(page - 1)">上一页</button>
          <span>{{ page }} / {{ Math.ceil(total / size) }}</span>
          <button :disabled="page * size >= total" @click="load(page + 1)">下一页</button>
        </div>
      </template>
    </div>
  </div>
</template>
<script setup>
import { ref, onBeforeUnmount } from 'vue'
import { caseApi } from '@/api'
const props = defineProps({ sourceUrl: { type: String, required: true } })
const open = ref(false),
  list = ref([]),
  total = ref(0),
  page = ref(1),
  busy = ref(false),
  failed = ref(false)
const size = 8
let seq = 0
function toggle() {
  open.value = !open.value
  if (open.value) load(1)
  else seq++
}
async function load(next) {
  const id = ++seq
  page.value = next
  busy.value = true
  failed.value = false
  try {
    const data = await caseApi.linkedCases({ sourceUrl: props.sourceUrl, page: next, size })
    if (id !== seq) return
    const last = Math.max(1, Math.ceil(data.total / size))
    if (next > last) return load(last)
    list.value = data.list
    total.value = data.total
  } catch {
    if (id === seq) failed.value = true
  } finally {
    if (id === seq) busy.value = false
  }
}
onBeforeUnmount(() => seq++)
</script>
<style scoped>
.batch {
  margin-top: 8px;
  font-size: 13px;
  color: #385851;
}
button {
  font: inherit;
  padding: 5px 10px;
  background: #fff;
  border: 1px solid #9ec9bf;
  border-radius: 6px;
  cursor: pointer;
  color: #075e50;
}
button:hover:not(:disabled) {
  background: #eff9f4;
}
button:disabled {
  color: #6f7c79;
  border-color: #d2ddda;
  cursor: default;
}
.inner {
  margin-top: 8px;
  padding: 14px;
  border-radius: 8px;
  background: #f4f8f6;
  overflow-wrap: anywhere;
  line-height: 1.7;
}
ol {
  margin: 6px 0 0;
  padding-left: 22px;
}
li {
  padding: 5px 0;
}
a {
  color: #075c50;
  text-underline-offset: 3px;
  font-size: 14px;
}
.pager {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
  margin-top: 10px;
}
</style>
