<template>
  <div v-if="selected" class="row">
    <b>已选案件 #{{ selected.id }}　{{ selected.name }}</b>
    <button type="button" @click="select(null)">改为新案件</button>
  </div>
  <details v-else ref="panel" @toggle="toggle">
    <summary>{{ filter ? '按案件筛选' : '追加到我发起的团队案件' }}</summary>
    <div class="row">
      <input
        type="search"
        v-model="input"
        placeholder="输入案件简称"
        aria-label="查找已有案件"
        maxlength="120"
        @keydown.enter.prevent="search"
      />
      <button type="button" :disabled="busy" @click="search">查找案件</button>
    </div>
    <p v-if="error" role="alert">案件列表加载失败，请重试。</p>
    <p v-else-if="!busy && !rows.length">
      {{ filter ? '暂无匹配的案件。' : '暂无匹配的案件，可直接在下方新建。' }}
    </p>
    <div class="row" v-for="c in rows" :key="c.id">
      <b>#{{ c.id }}　{{ c.name }}</b>
      <small>{{ c.total }} 项任务</small>
      <button type="button" @click="select(c)" :disabled="busy">选用此案</button>
    </div>
    <div class="row" v-if="page > 1 || more">
      <button type="button" @click="load(page - 1)" :disabled="busy || page <= 1">上一页</button>
      第 {{ page }} 页
      <button type="button" @click="load(page + 1)" :disabled="busy || !more">下一页</button>
    </div>
  </details>
</template>
<script setup>
import { ref } from 'vue'
import request from '@/api/request'
defineProps({ filter: Boolean })
const emit = defineEmits(['change'])
const selected = ref(null),
  panel = ref(null),
  input = ref(''),
  keyword = ref(''),
  rows = ref([]),
  page = ref(1),
  more = ref(false),
  busy = ref(false),
  error = ref(false)
function select(item) {
  selected.value = item
  emit('change', item?.id, item)
}
function toggle() {
  if (panel.value?.open) search()
}
function search() {
  if (busy.value) return
  keyword.value = input.value.trim()
  load(1)
}
async function load(n) {
  if (busy.value) return
  busy.value = true
  error.value = false
  try {
    const r = await request.post(
      '/user/board/search',
      { page: n, cases: true, mine: true, keyword: keyword.value },
      { quiet: true },
    )
    rows.value = r.items
    page.value = n
    more.value = r.more
  } catch {
    rows.value = []
    more.value = false
    error.value = true
  } finally {
    busy.value = false
  }
}
</script>
