<template>
  <details class="review-panel" @toggle="toggle">
    <summary>{{ team ? '从检索报告引入审阅材料' : '对比报告版本' }}</summary>
    <p v-if="team">选择个人归档的版本或差异清单。填入后请检查敏感信息并重新选择授权范围。</p>
    <div class="controls">
      <label v-if="team">引入内容<select v-model="mode"><option value="single">指定版本</option><option value="diff">差异清单</option></select></label>
      <label v-if="mode === 'diff'">原稿<select v-model="left" aria-label="原稿版本">
        <option value="">请选择原稿</option>
        <option v-for="v in rows" :key="v.id" :value="v.id">{{ versionLabel(v) }}</option>
      </select></label>
      <label>{{ mode === 'diff' ? '新稿' : '报告版本' }}<select v-model="right" aria-label="目标报告版本">
        <option value="">请选择版本</option>
        <option v-if="!team" value="current">当前工作稿</option>
        <option v-for="v in rows" :key="v.id" :value="v.id">{{ versionLabel(v) }}</option>
      </select></label>
    </div>
    <button type="button" :disabled="loading || !right || (mode === 'diff' && (!left || left === right))" @click="preview">
      {{ mode === 'diff' ? '生成差异清单' : '预览审阅材料' }}
    </button>
    <button type="button" :disabled="loading" @click="refresh">重新加载版本</button>
    <p role="status">{{ loading ? '读取中…' : message }}</p>
    <template v-if="result">
      <pre tabindex="0">{{ result }}</pre>
      <button v-if="team" type="button" @click="emit('insert', title, result)">填入材料，暂不共享</button>
      <button v-else type="button" @click="download">导出差异 Word</button>
    </template>
  </details>
</template>

<script setup>
import { ref, watch, onUnmounted } from 'vue'
import { useUserStore } from '@/store/user'
import { useSearchReport } from '@/store/searchReport'
import request from '@/api/request'
import { compareReports, versionLabel } from '@/utils/reportReview'
import { validateReport } from '@/utils/accountReport'
import { reportContent } from '@/utils/searchReport'
import { buildDocx, downloadBlob } from '@/utils/docx'

const props = defineProps({ team: Boolean })
const emit = defineEmits(['insert'])
const user = useUserStore()
const draft = useSearchReport()
const mode = ref(props.team ? 'single' : 'diff')
const rows = ref([]), left = ref(''), right = ref(''), loading = ref(false)
const message = ref(''), title = ref(''), result = ref('')
const path = '/case/research/report/versions'
let serial = 0
function clear() {
  serial++
  loading.value = false
  message.value = result.value = title.value = ''
}
function reset() {
  rows.value = []
  left.value = right.value = ''
  clear()
}
watch([left, right, mode], clear, { flush: 'sync' })
watch(() => user.token, reset, { flush: 'sync' })
watch(() => right.value === 'current' && result.value ? draft.snapshot() : '', (now, old) => {
  if (now && old && now !== old) clear()
})
onUnmounted(reset)
function toggle(event) {
  if (event.target.open) refresh()
  else reset()
}
async function run(action) {
  clear()
  const id = serial
  loading.value = true
  try {
    await action(() => id === serial)
  } catch (err) {
    if (id === serial) message.value = err.response?.data?.msg || err.message
  } finally {
    if (id === serial) loading.value = false
  }
}
function refresh() {
  reset()
  run(async active => {
    const list = await request.get(path, { quiet: true })
    if (!active()) return
    rows.value = list
    if (!list.length) message.value = '请先在检索报告中保存新版本'
  })
}
async function read(id) {
  const row = rows.value.find(v => v.id === id)
  const raw = await request.get(path + '/' + id, { quiet: true })
  return { label: versionLabel(row), data: validateReport(JSON.parse(raw)) }
}
function preview() {
  run(async active => {
    const [a, b] = await Promise.all([
      mode.value === 'diff' ? read(left.value) : null,
      right.value === 'current' ? null : read(right.value),
    ])
    if (!active()) return
    const target = b || { label: '当前工作稿', data: JSON.parse(draft.snapshot()) }
    title.value = (a ? '差异清单 · ' : '检索报告 · ') + target.label
    result.value = a ? '原稿　' + a.label + '\n新稿　' + target.label + '\n\n' + compareReports(a.data, target.data)
      : target.label + '\n' + reportContent(target.data.items, target.data.date, target.data.notes)
  })
}
async function download() {
  const id = serial
  try {
    const blob = await buildDocx('报告差异清单', result.value)
    if (serial === id) downloadBlob(blob, '报告差异清单.docx')
  } catch {
    if (serial === id) message.value = '导出失败，请重试'
  }
}
</script>

<style scoped>
.review-panel { background:#f4f9f8; padding:10px; border-radius:8px; min-width:0; }
summary,button { cursor:pointer; color:#00675d; font:inherit; }
button { border:0; background:transparent; padding:8px 8px 4px 0; font-weight:600; }
button:disabled { color:#788985; cursor:default; }
.controls { display:grid; grid-template-columns:repeat(auto-fit,minmax(min(100%,220px),1fr)); gap:10px; margin-top:10px; }
label,select { min-width:0; display:block; width:100%; box-sizing:border-box; }
select { padding:7px; border:1px solid #bdded5; border-radius:6px; color:inherit; background:white; }
pre { font:inherit; white-space:pre-wrap; overflow-wrap:anywhere; overflow:auto; max-height:35vh; background:white; padding:10px; }
</style>
