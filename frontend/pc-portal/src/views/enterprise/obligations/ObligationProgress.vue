<template>
  <el-dialog v-model="visible" :title="action ? actions[action] : '履约记录'" width="min(555px, 94vw)" top="7vh"
    :close-on-click-modal="!action" :close-on-press-escape="!busy" :show-close="!busy" @closed="reset">
    <header>
      <strong>{{ item.title }}</strong>
      <div>{{ item.contractTitle }} · {{ types[item.category] }} {{ yuan(item.amount) }} · {{ item.dueDate }} 到期</div>
      <div v-if="item.assignee">跟进人 {{ item.assignee }}</div>
    </header>
    <template v-if="action">
      <el-form label-position="top" :disabled="busy">
        <el-form-item v-if="action === 'COMPLETE'" label="实际完成日期" required>
          <el-date-picker v-model="completedOn" value-format="YYYY-MM-DD" type="date" />
          <span v-if="completedOn && completedOn > today" class="invalid">完成日期不能晚于今天</span>
        </el-form-item>
        <el-form-item :label="action === 'COMPLETE' ? '完成说明' : '操作原因'" :required="action !== 'COMPLETE'">
          <el-input v-model="note" type="textarea" :rows="4" maxlength="1000" show-word-limit
            :placeholder="action === 'COMPLETE' ? '可记录回单编号、验收情况或交付依据' : '填写本次变更的原因'" />
        </el-form-item>
      </el-form>
      <p class="fzt-sub">本次操作会保存在履约记录中。登记结果仅供内部跟踪，不发起交易或修改合同正文。</p>
      <el-alert v-if="conflict" title="记录已更新，当前输入已保留。请复制所需内容后关闭，核对最新状态。" type="warning" :closable="false" />
    </template>
    <div v-else v-loading="loading" class="history">
      <el-button v-if="error" type="primary" link @click="load()">加载失败，点击重试</el-button>
      <div v-for="event in rows" :key="event.revision" class="event">
        <div class="heading"><strong>{{ actions[event.action] }}</strong>
          <span class="fzt-sub">第 {{ event.revision }} 次记录 · {{ dateTime(event.createTime) }}</span></div>
        <p v-if="event.completedOn">实际完成于 {{ event.completedOn }}</p>
        <p v-if="event.note" class="note">{{ event.note }}</p>
        <details :open="event.action === 'EDIT' || event.action === 'CREATE'">
          <summary>当时的计划</summary>
          <p>{{ event.title }} · {{ types[event.category] }} {{ yuan(event.amount) }}</p>
          <p class="fzt-sub">{{ event.assignee || '未登记跟进人' }} · {{ event.dueDate }} 到期 · 提前 {{ event.remindDays }} 天提示</p>
          <p v-if="event.description">{{ event.description }}</p>
          <blockquote v-if="event.clause">{{ event.clause }}</blockquote>
        </details>
      </div>
      <el-pagination v-if="total > size" small layout="prev, pager, next" :pager-count="5" :total="total"
        :current-page="page" :page-size="size" @current-change="load" />
    </div>
    <template #footer>
      <el-button :disabled="busy" @click="visible = false">{{ action ? '返回' : '关闭' }}</el-button>
      <el-button v-if="action" :type="action === 'CANCEL' ? 'danger' : 'primary'" :disabled="!ready" :loading="busy" @click="save">
        {{ action === 'COMPLETE' ? '确认完成' : action === 'CANCEL' ? '确认取消节点' : '确认重新打开' }}
      </el-button>
    </template>
  </el-dialog>
</template>

<script setup>
import { computed, onBeforeUnmount, ref } from 'vue'
import { ElMessage } from 'element-plus'
import { obligationApi } from '@/api'
import { usePagedQuery } from '@/composables/usePagedQuery'
import { dateTime } from '@/utils/contracts'
import { actions, types, yuan } from '@/utils/obligations'

const props = defineProps({ today: String })
const emit = defineEmits(['changed'])
const item = ref({}), action = ref(''), visible = ref(false), busy = ref(false), conflict = ref(false)
const note = ref(''), completedOn = ref(null)
const ready = computed(() => !conflict.value && (action.value === 'COMPLETE'
  ? completedOn.value && completedOn.value <= props.today : note.value.trim()))
const { load, rows, loading, error, reset, total, size, page } = usePagedQuery(params => obligationApi.history(item.value.id, params), 6)
let active = true
function open(record, code) {
  item.value = record
  action.value = code
  completedOn.value = code === 'COMPLETE' ? props.today : null
  note.value = ''
  conflict.value = false
  visible.value = true
  if (!code) load(1)
}
async function save() {
  if (!active || busy.value || !ready.value) return
  busy.value = true
  try {
    await obligationApi.transition(item.value, { action: action.value, completedOn: completedOn.value, note: note.value.trim() || null })
    if (!active) return
    visible.value = false
    ElMessage.success('履约记录已更新')
    emit('changed')
  } catch (e) {
    if (active && [404, 409].includes(e.response?.status)) { conflict.value = true; emit('changed') }
  } finally { busy.value = false }
}
onBeforeUnmount(() => { active = false })
defineExpose({ open })
</script>

<style scoped>
header { overflow-wrap: anywhere; padding: 12px; background: #f1f7f5; border-radius: 9px; line-height: 1.7; margin-bottom: 16px; }
header strong { font-size: 16px; color: var(--deep); }
.invalid { width: 100%; color: #b42318; }
.el-alert { margin-top: 10px; }
.history { min-height: 100px; max-height: 55vh; overflow: auto; overflow-wrap: anywhere; }
.event { border-left: 2px solid var(--line); padding-left: 14px; margin: 0 0 22px 6px; line-height: 1.7; }
.event:first-child { border-color: var(--green); }
.heading { display: flex; gap: 3px 12px; justify-content: space-between; flex-wrap: wrap; }
p, blockquote { white-space: pre-wrap; margin-top: 4px; }
.note { color: var(--deep); }
summary { cursor: pointer; color: var(--green); margin-top: 6px; font-size: 13px; }
blockquote { padding: 6px 10px; background: var(--paper); color: var(--muted); }
</style>
