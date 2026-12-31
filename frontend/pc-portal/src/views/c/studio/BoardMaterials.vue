<template>
  <div class="grants">
    <h3>任务材料 · {{ task.files.length }}</h3>
    <p v-if="owner">
      发起人始终可读。经办人接收后、复核人首次收到提交后，才可查看授权文字。停止共享后，对方已保存的副本无法收回。
    </p>
    <p v-else>只展示获授权的材料。打开记录会提供给任务发起人。</p>
    <article v-for="m in task.files" :key="m.id">
      <div class="row">
        <b>#{{ m.id }}　{{ m.name }}</b
        ><small>{{ m.size }} 字</small>
        <button v-if="opened === m.id" @click="hide">收起正文</button>
        <button v-else :disabled="busy || loading" @click="read(m)">查看文字</button>
      </div>
      <MaterialParagraphs v-if="opened === m.id" :body="body" :busy="busy" :review="review"
        :focus-line="focusLine" :origin="origin" @annotate="$emit('annotate', m.id, $event)" />
      <div class="row" v-if="owner">
        <template v-if="!isClosed(task)">
          <label
            >授权范围<select
              :aria-label="'材料 ' + m.id + ' 授权范围'"
              :value="m.audience"
              :disabled="busy || loading"
              @change="permit(m, $event)"
            >
              <option v-for="[v, n] in options" :key="v" :value="v">{{ n }}</option>
            </select></label
          >
          <button v-if="m.audience !== 'OWNER'" :disabled="busy" @click="restrict(m, 'OWNER')">
            停止共享
          </button>
        </template>
        <button :disabled="busy" @click="remove(m)">移除材料</button>
      </div>
    </article>
    <p v-if="error" role="alert">{{ error }}</p>
    <details v-if="owner && !isClosed(task)" ref="editor">
      <summary>添加材料文字</summary>
      <form @submit.prevent="share">
        <ReportReview v-if="active" :key="task.id" team @insert="insertReport" />
        <label v-if="s.files.length"
          >从本地卷宗摘录
          <select v-model="selected" @change="copy">
            <option value="">手动填写</option>
            <option v-for="(f, i) in s.files" :key="i" :value="i">{{ i + 1 }}. {{ f.name }}</option>
          </select>
        </label>
        <p>
          只提交下方名称和文字。摘录时尝试遮盖常见号码和邮箱，请人工核对人名、地址等信息。原始附件不会上传。
        </p>
        <label>材料简称<input maxlength="180" required v-model.trim="name" /></label>
        <label>共享文字<textarea rows="5" maxlength="50000" required v-model="text"></textarea></label>
        <small>{{ text.length }} / 50000 字</small>
        <div class="row">
          <label
            >允许查看<select v-model="audience">
              <option v-for="[v, n] in options" :key="v" :value="v">{{ n }}</option>
            </select></label
          >
          <button
            class="primary"
            :disabled="busy || !name || name.length > 180 || !text.trim() || text.length > 50000"
          >
            保存材料
          </button>
        </div>
      </form>
    </details>
  </div>
</template>
<script setup>
import MaterialParagraphs from './MaterialParagraphs.vue'
import { computed, shallowRef, ref, watch, onUnmounted } from 'vue'
import ReportReview from '@/components/ReportReview.vue'
import request from '@/api/request'
import { audiences, isClosed } from './board'
import { redact } from './core'
const props = defineProps({ task: Object, review: Boolean, owner: Boolean, s: Object, busy: Boolean, active: Boolean })
const emit = defineEmits(['save', 'refresh', 'annotate'])
const selected = ref(''),
  name = ref(''),
  text = ref(''),
  audience = ref('OWNER'),
  editor = ref()
const opened = ref(null),
  body = ref(''),
  error = ref(''),
  loading = ref(false)
const options = computed(() =>
  Object.entries(audiences).filter(([v]) => {
    const t = props.task,
      handler = t.handlerId !== t.ownerId && !t.handlerSealed,
      reviewer = t.reviewerId && t.reviewerId !== t.ownerId && !t.reviewerSealed
    return (
      v === 'OWNER' ||
      (v === 'HANDLER' && handler) ||
      (v === 'REVIEWER' && reviewer) ||
      (v === 'BOTH' && handler && reviewer)
    )
  }),
)
const path = computed(() => '/user/board/' + props.task.id + '/materials')
const focusLine = ref(0), origin = shallowRef(null)
let serial = 0
function hide() {
  serial++
  focusLine.value = 0
  origin.value = null
  opened.value = null
  body.value = ''
  loading.value = false
}
watch([() => props.task.revision, () => props.active], hide)
watch(options, (available) => {
  if (!available.some(([key]) => key === audience.value)) audience.value = 'OWNER'
})
onUnmounted(hide)
async function read(m, number = 0, from = null) {
  hide()
  error.value = ''
  loading.value = true
  const seq = serial
  try {
    const r = await request.post(path.value + '/' + m.id + '/read', {}, { quiet: true })
    if (seq !== serial || !props.active) return
    focusLine.value = number
    origin.value = from
    body.value = r.body
    opened.value = m.id
    emit('refresh')
  } catch {
    if (seq === serial) {
      error.value = '无法查看这份材料，请核对授权或刷新'
      emit('refresh')
    }
  } finally {
    if (seq === serial) loading.value = false
  }
}
function insertReport(title, bodyText) {
  if (props.busy || !props.active || !props.owner || isClosed(props.task)) return
  if ((name.value || text.value) && !confirm('替换尚未保存的材料名称和文字？')) return
  selected.value = ''
  audience.value = 'OWNER'
  name.value = redact(title)
  text.value = redact(bodyText)
  error.value = text.value.length > 50000 ? '超过 50000 字，请删减后再保存' : ''
}
function copy() {
  const f = props.s.files[selected.value]
  name.value = redact(f?.name || '')
  text.value = redact(f?.text || '')
}
function share() {
  if (
    !confirm(
      '确认将材料“' +
        name.value +
        '”的名称及文字保存到服务器？可见范围为发起人和所选角色（' +
        audiences[audience.value] +
        '）。',
    )
  )
    return
  emit('save', {
    url: path.value,
    data: { name: name.value, body: text.value, audience: audience.value },
    done: () => {
      selected.value = name.value = text.value = ''
      audience.value = 'OWNER'
      if (editor.value) editor.value.open = false
    },
  })
}
function permit(m, e) {
  const to = e.target.value
  e.target.value = m.audience
  restrict(m, to)
}
function restrict(m, to) {
  if (!confirm('确认将“' + m.name + '”的查看权限改为“' + audiences[to] + '”？')) return
  hide()
  emit('save', { url: path.value + '/' + m.id, data: { audience: to } })
}
function remove(m) {
  if (!confirm('从服务器删除“' + m.name + '”的文字？此操作无法恢复，操作记录仍保留。')) return
  hide()
  emit('save', { url: path.value + '/' + m.id, remove: true })
}
function locate({ id, number }, from) {
  const m = props.task.files.find(file => file.id === id)
  if (!m || !props.active || props.busy) return
  read(m, number, from)
}
defineExpose({ locate, hasDraft: () => !!(name.value || text.value) })
</script>
<style scoped>
.grants label {
  display: block;
  font-size: 14px;
}
.grants input,
.grants select {
  margin-top: 4px;
}
</style>
