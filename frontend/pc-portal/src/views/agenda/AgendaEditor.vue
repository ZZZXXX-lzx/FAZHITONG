<template>
  <el-dialog v-model="visible" :title="caption" width="min(530px, 94vw)" top="6vh"
    :show-close="!busy" :close-on-click-modal="false" :close-on-press-escape="!busy" @closed="close">
    <el-form label-position="top" :disabled="busy" @submit.prevent="submit">
      <el-form-item v-if="!item && canTask && !context?.contractId" label="事项类型">
        <el-radio-group v-model="kind" @change="switchKind">
          <el-radio-button value="EVENT">个人安排</el-radio-button>
          <el-radio-button value="TASK">律师待办</el-radio-button>
        </el-radio-group>
      </el-form-item>
      <el-form-item label="事项名称" required>
        <el-input v-model="form.title" :maxlength="task ? 200 : 160" show-word-limit
          :placeholder="task ? '如，核对证据原件' : '如，开庭、客户会面或合同讨论'" />
      </el-form-item>
      <el-form-item :label="task ? '到期日' : '安排日期'" :required="!task">
        <div class="date">
          <el-date-picker v-model="form.date" value-format="YYYY-MM-DD" type="date"
            :placeholder="task ? '可稍后安排' : '请选日期'" />
          <el-checkbox v-if="!task" v-model="form.allDay">全天</el-checkbox>
        </div>
      </el-form-item>
      <el-form-item v-if="!task && !form.allDay" label="起止时间（北京时间）" required>
        <div class="times">
          <input type="time" aria-label="开始时间" v-model="form.startTime" :disabled="busy" />
          <span>至</span>
          <input type="time" aria-label="结束时间" v-model="form.endTime" :disabled="busy" />
        </div>
        <span v-if="!validTime" class="invalid">结束时间应晚于开始时间，且在同一天内。</span>
      </el-form-item>
      <el-form-item v-if="linkType" :label="linkType === 'case' ? '关联案件' : '关联合同'">
        <el-select v-model="form.linkId" filterable clearable remote :remote-method="find" :loading="searching"
          :placeholder="linkType === 'case' ? '选填，输入案名搜索' : '选填，输入合同名称或编号搜索'"
          @visible-change="show => show && find('')">
          <el-option v-for="option in options" :key="option.id" :label="option.label" :value="option.id" />
        </el-select>
      </el-form-item>
      <template v-if="!task">
        <el-form-item label="地点">
          <el-input v-model="form.location" maxlength="160" placeholder="选填，会议室、法院或线上会议" />
        </el-form-item>
        <el-form-item label="备注">
          <el-input v-model="form.note" type="textarea" maxlength="1000" :rows="2" show-word-limit placeholder="选填，记录要携带的材料或注意事项" />
        </el-form-item>
      </template>
      <el-alert v-if="stale" type="warning" :closable="false" title="记录或关联资料已变化。当前输入已保留，请复制需要的内容后重新打开。" />
      <div v-else-if="overlap" class="overlap" role="status">
        <strong>与 {{ overlap.count }} 项安排重叠</strong>
        <p v-if="overlap.first">已占用 {{ overlap.first.startTime }} – {{ overlap.first.endTime }}{{ overlap.count > 1 ? ' 等时段' : '' }}</p>
        <el-button v-if="overlap.suggested" type="primary" plain @click="reschedule">
          改到 {{ overlap.suggested.startTime }} – {{ overlap.suggested.endTime }}
        </el-button>
        <p v-else>当天稍晚没有足够的连续空档，可手动调整日期或时长。</p>
        <el-checkbox v-model="accept" class="accept">已核对时间，仍要保存重叠的日程</el-checkbox>
      </div>
      <p v-else class="fzt-sub">{{ task ? '会同步到律师工作台。未设置日期时可在“未定日期”中找到。' : '仅当前账号可见。系统会检查与其他定时安排的时间冲突。' }}</p>
    </el-form>
    <template #footer>
      <el-button :disabled="busy" @click="visible = false">取消</el-button>
      <el-button type="primary" :disabled="!ready" :loading="busy" @click="submit">保存{{ task ? '待办' : '日程' }}</el-button>
    </template>
  </el-dialog>
</template>

<script setup>
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import { agendaApi, consultationApi, contractApi } from '@/api'

const props = defineProps({ role: String })
const emit = defineEmits(['saved', 'conflict'])
const visible = ref(false), busy = ref(false), item = ref(null), form = ref({})
const context = ref(null), kind = ref('EVENT')
const options = ref([]), searching = ref(false)
const overlap = ref(null), accept = ref(false), stale = ref(false)
const canTask = computed(() => ['LAWYER', 'ADMIN'].includes(props.role))
const task = computed(() => kind.value === 'TASK')
const caption = computed(() => (item.value ? '编辑' : '新建') + (task.value ? '待办' : '日程'))
const linkType = computed(() => {
  if (task.value || context.value?.caseId || props.role === 'LAWYER') return 'case'
  return props.role === 'ENTERPRISE' || context.value?.contractId ? 'contract' : null
})
const validTime = computed(() => task.value || form.value.allDay ||
  form.value.startTime && form.value.endTime && form.value.startTime < form.value.endTime)
const ready = computed(() => !stale.value && (!overlap.value || accept.value) && form.value.title?.trim() &&
  form.value.title.length <= (task.value ? 200 : 160) && (task.value || form.value.date) && validTime.value)
let version = 0, lookup = 0

function clearWarning() { overlap.value = null; accept.value = false }
function reschedule() {
  if (busy.value || !overlap.value?.suggested) return
  Object.assign(form.value, overlap.value.suggested)
  clearWarning()
}
watch(() => [form.value.date, form.value.allDay, form.value.startTime, form.value.endTime], clearWarning)
function close() {
  version++
  lookup++
  options.value = []
  form.value = {}
  item.value = context.value = null
}
function open(row, date, link, type = 'EVENT') {
  version++
  lookup++
  item.value = row
  kind.value = row?.kind || type
  context.value = row || link
  const target = context.value
  const linkId = target?.caseId || target?.contractId || null
  options.value = linkId ? [{ id: linkId, label: target.linkedTitle + ' · #' + linkId }] : []
  form.value = {
    title: row?.title || '', date: row ? row.itemDate : date, linkId, allDay: !row?.startTime,
    startTime: row?.startTime || '09:00', endTime: row?.endTime || '10:00',
    location: row?.location || '', note: row?.note || '',
  }
  stale.value = busy.value = searching.value = false
  clearWarning()
  visible.value = true
}
function switchKind() {
  clearWarning()
  if (props.role === 'ADMIN' && !context.value?.caseId) {
    form.value.linkId = null
    options.value = []
    lookup++
    searching.value = false
  }
}

async function find(word) {
  if (!visible.value || !linkType.value) return
  const request = ++lookup
  searching.value = true
  const params = { page: 1, size: 20, keyword: word.trim() || undefined }
  try {
    const result = await (linkType.value === 'case' ? consultationApi.caseList(params) : contractApi.enterpriseList(params))
    if (request !== lookup) return
    const selected = options.value.find(row => row.id === form.value.linkId)
    const fresh = result.list.map(row => ({ id: row.id, label: (row.caseName || row.title || '未命名') + ' · #' + row.id }))
    options.value = selected && !fresh.some(row => row.id === selected.id) ? [selected, ...fresh] : fresh
  } catch {
    if (request === lookup) options.value = options.value.filter(row => row.id === form.value.linkId)
  } finally { if (request === lookup) searching.value = false }
}

async function submit() {
  if (busy.value || !ready.value) return
  const request = version
  busy.value = true
  const data = form.value
  const caseId = linkType.value === 'case' ? data.linkId || null : null
  const contractId = linkType.value === 'contract' ? data.linkId || null : null
  const title = data.title.trim()
  try {
    if (task.value) {
      const input = { caseId, title, dueDate: data.date || null }
      if (item.value) await consultationApi.editTask(item.value, input)
      else await consultationApi.createTask(input)
    } else {
      const input = { caseId, contractId, title, date: data.date, location: data.location, note: data.note,
        startTime: data.allDay ? null : data.startTime, endTime: data.allDay ? null : data.endTime }
      if (item.value) await agendaApi.edit(item.value, input, accept.value)
      else await agendaApi.create(input, accept.value)
    }
    if (version !== request) return
    visible.value = false
    ElMessage.success(task.value ? '待办已保存' : '日程已保存')
    emit('saved', { date: data.date, caseId, contractId, kind: kind.value })
  } catch (e) {
    if (request !== version) return
    if (!task.value && e.response?.status === 422) overlap.value = e.response.data?.data || { count: 1 }
    if ([404, 409].includes(e.response?.status)) { stale.value = true; emit('conflict') }
  } finally { if (request === version) busy.value = false }
}
onBeforeUnmount(close)
defineExpose({ open })
</script>

<style scoped>
.date, .times { display: flex; align-items: center; gap: 14px; width: 100%; }
.date :deep(.el-date-editor) { flex: 1; min-width: 0; }
.times { display: grid; grid-template-columns: minmax(0,1fr) auto minmax(0,1fr); }
.times input { border: 1px solid #c4d2cd; padding: 7px 9px; border-radius: 6px; width: 100%; min-width: 0; font: inherit; line-height: 1.4; color: var(--ink); background: #fff; }
.overlap { padding: 10px 14px 6px; color: #834614; background: #fff6e7; border: 1px solid #f3d3a9; border-radius: 8px; }
.overlap strong, .overlap p { display: block; line-height: 1.55; }
.overlap .el-button { margin: 5px 0; }
.invalid, .accept { color: #a64317; }
.accept { white-space: normal; min-height: 36px; height: auto; }
</style>
