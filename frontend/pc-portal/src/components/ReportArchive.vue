<template>
  <section class="archive">
    <div class="actions">
      <button :aria-expanded="expanded" @click="toggle">我的报告与历史版本 {{ expanded ? '▴' : '▾' }}</button>
      <button :disabled="busy || checking" @click="save">保存为新版本</button>
    </div>
    <small>按报告标题归档，独立于自动保存草稿。仅本人可见。</small>
    <p role="status">{{ busy ? '处理中…' : message }}</p>
    <template v-if="expanded">
      <div class="actions">
        <span>{{ groups.size }} 份报告 · 已用 {{ versions.length }}/100 个版本</span>
        <button :disabled="busy" @click="run(refresh)">刷新列表</button>
      </div>
      <input v-model.trim="keyword" type="search" aria-label="搜索已保存的报告" placeholder="按标题查找报告" maxlength="80">
      <p v-if="!filtered.length && !busy">{{ versions.length ? '没有匹配的标题' : '暂无归档，填写标题后可保存新版本。' }}</p>
      <details v-for="[title, rows] in filtered" :key="title">
        <summary>{{ title }} · {{ rows.length }} 个版本</summary>
        <div v-for="row in rows" :key="row.id" class="version">
          <div>#{{ row.id }} · {{ row.savedAt.slice(0, 19) }} · <span>{{ row.materials }} 份材料</span></div>
          <div class="actions">
            <button :disabled="busy" @click="preview(row)">预览版本</button>
            <button :disabled="busy" class="remove" @click="remove(row)">删除此版</button>
          </div>
          <div v-if="selected?.id === row.id" class="snapshot">
            <strong>{{ title }} · {{ selected.data.date || '未设核对日期' }}</strong>
            <pre>{{ reportContent(selected.data.items, selected.data.date, selected.data.notes) }}</pre>
            <button :disabled="busy || checking || draft.syncing" @click="restore">载入本页并断开同步</button>
          </div>
        </div>
      </details>
    </template>
  </section>
</template>

<script setup>
import { computed, ref, watch, onUnmounted } from 'vue'
import request from '@/api/request'
import { useUserStore } from '@/store/user'
import { useSearchReport } from '@/store/searchReport'
import { validateReport } from '@/utils/accountReport'
import { reportContent } from '@/utils/searchReport'

defineProps({ checking: Boolean })
const user = useUserStore()
const draft = useSearchReport()
const url = '/case/research/report/versions'
const config = { quiet: true }
const versions = ref([])
const expanded = ref(false)
const selected = ref(null)
const message = ref('')
const keyword = ref('')
const busy = ref(false)
const groups = computed(() => {
  const result = new Map()
  for (const row of versions.value) {
    if (!result.has(row.title)) result.set(row.title, [])
    result.get(row.title).push(row)
  }
  return result
})
const filtered = computed(() => [...groups.value].filter(([title]) =>
  title.toLowerCase().includes(keyword.value.toLowerCase())))

let generation = 0
function reset() {
  generation++
  versions.value = []
  selected.value = null
  keyword.value = message.value = ''
  expanded.value = busy.value = false
}
watch(() => user.token, reset, { flush: 'sync' })
onUnmounted(reset)

async function run(action) {
  if (busy.value || !user.token) return
  const session = generation
  const active = () => session === generation
  busy.value = true
  message.value = ''
  try {
    await action(active)
  } catch (e) {
    if (active()) message.value += e.response?.data?.msg || e.message
  } finally {
    if (active()) busy.value = false
  }
}
async function refresh(active) {
  const rows = await request.get(url, config)
  if (!active()) return
  versions.value = rows
  selected.value = null
}
function toggle() {
  expanded.value = !expanded.value
  if (expanded.value) run(refresh)
}
function save() {
  if (!draft.name.trim()) {
    message.value = '请先填写报告标题'
    return
  }
  run(async active => {
    const report = validateReport(JSON.parse(draft.snapshot()))
    await request.post(url, { report }, config)
    if (!active()) return
    message.value = '已保存新版本。'
    keyword.value = ''
    expanded.value = true
    await refresh(active)
  })
}
function preview(row) {
  run(async active => {
    const payload = await request.get(url + '/' + row.id, config)
    if (active()) selected.value = { id: row.id, data: validateReport(JSON.parse(payload)) }
  })
}
function restore() {
  if (!selected.value || !window.confirm('将替换本页报告并断开自动保存，未保存的修改会丢失。账号草稿和历史版本保持不变。继续吗？')) return
  draft.restoreVersion(selected.value.data)
  selected.value = null
  expanded.value = false
  message.value = '已载入本页。修改后可保存为新版本。'
}
function remove(row) {
  if (!window.confirm('永久删除《' + row.title + '》在 ' + row.savedAt + ' 保存的版本？')) return
  run(async active => {
    await request.delete(url + '/' + row.id, config)
    if (!active()) return
    versions.value = versions.value.filter(v => v.id !== row.id)
    if (selected.value?.id === row.id) selected.value = null
    message.value = '已删除此版本'
  })
}
</script>

<style scoped>
button, summary { cursor:pointer; color:#00675d; font:inherit; padding:6px 0; }
button { background:transparent; border:0; font-weight:600; }
button:disabled { opacity:.55; cursor:default; }
input { display:block; width:100%; box-sizing:border-box; min-width:0; border:1px solid #bdded5; border-radius:6px; padding:8px; font:inherit; }
small { color:#546f69; }
.version span { white-space:nowrap; }
.snapshot button { width:100%; background:#00675d; color:white; border-radius:6px; }
.snapshot pre { margin:6px 0; }

.archive { padding: 10px 12px; border: 1px solid #bdded5; border-radius: 8px; }
.actions { display:flex; align-items:center; flex-wrap:wrap; justify-content:space-between; gap:4px 12px; }
details, .version { border-top:1px solid #dbe9e6; margin-top:8px; padding-top:8px; }
.version { font-size:13px; }
.archive .remove { color:#973f21; }
.snapshot { background:#f3f8f7; padding:10px; }
pre { white-space:pre-wrap; max-height:30vh; overflow:auto; font:inherit; }
</style>
