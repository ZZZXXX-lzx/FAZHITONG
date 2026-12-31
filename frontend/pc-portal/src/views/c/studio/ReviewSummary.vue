<template>
  <details class="review-summary" @toggle="toggle">
    <summary>批注汇总与导出 · 已确认 {{ counts.resolved }}/{{ total }}（{{ percent }}%）</summary>
    <progress :value="counts.resolved" :max="total" aria-label="审阅进度"></progress>
    <p>待答复 {{ counts.unanswered }} · 待确认 {{ counts.answered }} · 已确认 {{ counts.resolved }}</p>
    <div class="row">
      <select v-model="scope" aria-label="批注范围">
        <option value="">全部意见</option><option value="paragraph">全部段落批注</option>
        <option value="general">普通意见</option>
        <option v-for="id in ids" :key="id" :value="id">材料 #{{ id }}</option>
      </select>
      <select v-model="state" aria-label="批注状态">
        <option value="">全部状态</option>
        <option v-for="(label, key) in states" :key="key" :value="key">{{ label }}</option>
      </select>
      <button :disabled="loading || !filtered.length" @click="download">导出批注 Word</button>
    </div>
    <small>仅导出筛选后的意见、答复和反馈。文件可能含敏感信息，请妥善保存。</small>
    <p role="status">{{ loading ? '正在核对版本…' : message || '筛选结果 ' + filtered.length + ' 条' }}</p>
    <button v-if="message" @click="load">重新读取汇总</button>
    <div class="list">
      <div v-for="r in filtered" :key="r.id">
        <b>#{{ r.id }} · {{ states[r.state] }}</b> {{ r.question }}
        <p v-if="r.reply">答复　{{ r.reply }}</p><p v-if="r.feedback">反馈　{{ r.feedback }}</p>
      </div>
    </div>
  </details>
</template>
<script setup>
import { computed, ref, onUnmounted, watch } from 'vue'
import request from '@/api/request'
import { buildDocx, downloadBlob } from '@/utils/docx'
import { collectReviews, states, summaryText } from './reviewSummary'
const props = defineProps({ task: Object })
const counts = computed(() => props.task.issues.counts)
const total = computed(() => counts.value.unanswered + counts.value.answered + counts.value.resolved)
const percent = computed(() => Math.floor(100 * counts.value.resolved / total.value))
const rows = ref([]), state = ref(''), scope = ref(''), message = ref(''), loading = ref(false)
const ids = computed(() => [...new Set(rows.value.filter(r => r.location).map(r => r.location.id))])
const filtered = computed(() => rows.value.filter(r => (!state.value || state.value === r.state) &&
  (!scope.value || (scope.value === 'general' ? !r.location : scope.value === 'paragraph' ? r.location : r.location?.id === scope.value))))
let serial = 0, open = false
function reset(clearFilters = true) {
  serial++
  rows.value = []
  if (clearFilters) state.value = scope.value = ''
  message.value = ''
  loading.value = false
}
function toggle(e) {
  open = e.target.open
  if (open) load()
  else reset()
}
watch(() => props.task.revision, () => open ? load() : reset())
onUnmounted(reset)
async function load() {
  reset(false)
  const id = serial
  loading.value = true
  try {
    const url = '/user/board/' + props.task.id + '/issues'
    const result = await collectReviews(props.task.issues, (page, resolved) => {
      if (serial !== id) throw Error('已停止')
      return request.get(url, { params: { page, resolved }, quiet: true })
    })
    if (serial === id) rows.value = result
  } catch (e) {
    if (serial === id) message.value = e.message
  } finally {
    if (serial === id) loading.value = false
  }
}
async function download() {
  const id = serial
  const selection = [state.value, scope.value]
  const label = ({ paragraph: '段落批注', general: '普通意见', '': '全部意见' })[scope.value] || '材料 #' + scope.value
  const body = summaryText(props.task, filtered.value, label + ' · ' + (states[state.value] || '全部状态'))
  try {
    const file = await buildDocx('审阅意见汇总', body)
    if (serial === id && selection[0] === state.value && selection[1] === scope.value) downloadBlob(file, '任务-' + props.task.id + '-审阅意见.docx')
  } catch {
    if (serial === id) message.value = '导出失败，请重试'
  }
}
</script>
<style scoped>
.review-summary { margin:10px 0; padding:10px; background:white; border-radius:8px; }
summary { cursor:pointer; color:#00675d; font-weight:600; }
progress { width:100%; accent-color:#00755e; margin-top:10px; }
.list { max-height:38vh; overflow:auto; overflow-wrap:anywhere; }
.list > div { padding:8px; border-top:1px solid #dae7e3; white-space:pre-wrap; }
</style>
