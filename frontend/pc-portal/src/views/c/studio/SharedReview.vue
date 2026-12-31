<template>
  <details class="shared-review" @toggle="toggle">
    <summary>协同审阅稿{{ dirty() ? ' · 本页有未保存内容' : '' }}</summary>
    <p>任务发起人、已接收的经办人和获准复核的成员可见，任务移交后新参与人也可见。请勿粘贴受限材料。</p>
    <div class="row">
      <button :disabled="saving || loading" @click="refresh">同步审阅稿</button>
      <button v-if="dirty()" :disabled="saving" @click="revert">放弃本页修改</button>
      <button :disabled="!ready || saving || dirty()" @click="download">导出审阅稿 Word</button>
    </div>
    <p role="status">{{ message || '展开时每 5 秒检查更新。按段保存，不会自动提交。' }}</p>
    <div v-if="ready">
      <div v-for="part in parts" :key="part.section" class="part">
        <label>{{ part.title }}
          <textarea v-model="part.text" :aria-label="part.title" :disabled="saving" :readonly="!writable" maxlength="10000" rows="3"></textarea>
        </label>
        <small>{{ part.text.length }}/10000 · 版本 {{ part.version }}
          <span v-if="part.editor"> · 编辑人 #{{ part.editor }} · {{ part.time }}</span>
        </small>
        <div v-if="part.remote" class="conflict">
          <b>此段已被更新 · 版本 {{ part.remote.revision }} · 编辑人 #{{ part.remote.editorId }}</b>
          <pre>{{ part.remote.body || '（已清空）' }}</pre>
          <p>本页修改仍在上方。可手动合并后继续，或放弃本页修改。</p>
          <button @click="accept(part, false)">采用对方版本</button>
          <button v-if="writable" @click="accept(part, true)">已合并，保留本页待保存</button>
        </div>
        <button v-else-if="writable" :disabled="saving || busy || part.text === part.base" @click="save(part)">保存{{ part.title }}</button>
      </div>
    </div>
  </details>
</template>
<script setup>
import { ref, computed, watch, onUnmounted } from 'vue'
import request from '@/api/request'
import { buildDocx, downloadBlob } from '@/utils/docx'
const props = defineProps({ task: Object, active: Boolean, busy: Boolean })
const emit = defineEmits(['refresh'])
const path = '/user/board/' + props.task.id + '/review-draft'
const empty = () => ['事实核对', '争议分析', '处理建议'].map((title, i) =>
  ({ title, section: i+1, version: 0, base: '', text: '', remote: null }))
const parts = ref(empty()), message = ref(''), ready = ref(false), saving = ref(false), loading = ref(false)
const writable = computed(() => ['ACTIVE', 'REVIEW', 'RETURNED'].includes(props.task.stage))
const dirty = () => parts.value.some(p => p.text !== p.base || p.remote)
defineExpose({ hasDraft: () => saving.value || dirty() })
let interval, serial = 0, open = false
function revert() {
  if (!confirm('放弃尚未保存的审阅稿修改并重新同步？')) return
  for (const p of parts.value) {
    if (p.remote) update(p, p.remote, false)
    else p.text = p.base
  }
  refresh()
}
function stop() {
  clearInterval(interval)
  serial++
  loading.value = saving.value = false
}
function discard() {
  stop()
  ready.value = false
  parts.value = empty()
  message.value = ''
}
function sync() {
  clearInterval(interval)
  if (!open || !props.active) return
  refresh()
  interval = setInterval(() => { if (!document.hidden) refresh() }, 5000)
}
function toggle(e) {
  open = e.target.open
  sync()
}
watch(() => props.active, active => active ? sync() : discard())
watch(() => props.task.revision, sync)
onUnmounted(discard)
function update(p, row, keep) {
  if (!keep) p.text = row.body
  p.version = row.revision
  p.base = row.body
  p.editor = row.editorId
  p.time = row.updatedAt
  p.remote = null
}
function accept(p, keep) {
  if (!keep && !confirm('用对方版本替换本页修改？')) return
  update(p, p.remote, keep)
  message.value = keep ? '请核对合并内容后再保存。' : '已采用对方版本'
}
function failure(e) {
  if ([401, 403, 404].includes(e.response?.status)) {
    discard()
    emit('refresh')
  }
  message.value = e.response?.data?.msg || e.message || '请求失败，请重试'
}
async function refresh() {
  if (!props.active || saving.value || loading.value) return
  const id = ++serial
  loading.value = true
  try {
    const data = await request.get(path, { quiet: true })
    if (id !== serial) return
    if (data.taskRevision !== props.task.revision) {
      message.value = '任务已变化，正在刷新权限'
      emit('refresh')
      return
    }
    for (const row of data.items) {
      const p = parts.value[row.section-1]
      if (row.revision < p.version || (row.revision === p.version && p.editor)) continue
      if (p.text !== p.base && p.text !== row.body) p.remote = row
      else update(p, row, false)
    }
    ready.value = true
    message.value = writable.value ? '' : '当前任务只允许查阅'
  } catch (e) {
    if (id === serial) failure(e)
  } finally {
    if (id === serial) loading.value = false
  }
}
async function save(p) {
  if (!writable.value || saving.value || p.remote || props.busy) return
  if (!p.text.trim() && !confirm('确认清空这一段的共享内容？')) return
  const id = ++serial
  loading.value = false
  saving.value = true
  const body = p.text
  try {
    await request.post(path, { taskRevision: props.task.revision, section: p.section, revision: p.version, body }, { quiet: true })
    if (id !== serial) return
    p.base = body
    p.version++
    p.editor = null
    message.value = '已保存'
  } catch (e) {
    if (id === serial) failure(e)
  } finally {
    if (id === serial) {
      saving.value = false
      await refresh()
    }
  }
}
async function download() {
  const task = props.task.id
  const text = parts.value.map(p => p.title + ' · 版本 ' + p.version + '\n' + (p.base || '（未填写）')).join('\n\n')
  try {
    const file = await buildDocx('任务 #' + task + ' 协同审阅稿', text)
    if (props.active && ready.value) downloadBlob(file, '协同审阅稿-' + task + '.docx')
  } catch { message.value = '导出失败，请重试' }
}
</script>
<style scoped>
.shared-review { margin:14px 0; padding:14px; background:#f2f7f5; border-radius:10px; }
summary { cursor:pointer; color:#00675d; font-weight:600; }
.part { margin-top:10px; padding:12px; border-radius:8px; background:white; }
.part label,.part small { display:block; margin-bottom:8px; }
.part textarea { width:100%; box-sizing:border-box; display:block; }
.conflict { padding:10px; background:#fff4d9; }
pre { white-space:pre-wrap; overflow-wrap:anywhere; max-height:200px; overflow:auto; }
</style>
