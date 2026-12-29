<template>
  <section class="task-detail">
    <div class="row heading">
      <small>{{ task.caseName }}　/　任务 #{{ task.id }} · 版本 {{ task.revision }}</small>
      <button @click="$emit('back')" :disabled="busy">返回看板</button>
    </div>
    <h2>{{ task.title }}</h2>
    <div class="row">
      <strong>{{ stages[task.stage] }}</strong>
      <mark v-if="taskDue(task, today)">{{ taskDue(task, today) }}</mark>
      <span v-if="task.due">期限 {{ task.due }}</span>
    </div>
    <p>
      发起人 #{{ task.ownerId }}　经办人 #{{ task.handlerId }}　{{
        task.reviewerId ? '复核人 #' + task.reviewerId : '个人任务，无需复核'
      }}
    </p>
    <p v-if="invitation">请先核对发起人和任务。接收后可查阅办理说明、操作记录和已授权的材料。</p>
    <pre v-else-if="task.brief" class="summary">{{ task.brief }}</pre>
    <p v-if="isClosed(task)">任务已停止共享。发起人可查阅过往记录。</p>
    <button v-if="owner && isClosed(task)" class="primary" @click="$emit('reassign')">重新分派</button>
    <div v-if="changed" role="alert" class="conflict">
      其他设备或成员更新了任务。请核对最新记录后再提交，本页草稿已保留。
      <button @click="changed = false">已核对新版本</button>
    </div>
    <template v-if="options.length">
      <label v-if="!invitation || options.includes('DECLINE')">
        {{ invitation ? '拒收原因（接收时无需填写）' : '办理意见或变更原因' }}
        <textarea
          v-model="note"
          maxlength="3000"
          rows="3"
          :disabled="busy"
          placeholder="记录将保存在案件历史中，提交前请核对内容"
        ></textarea>
      </label>
      <div class="row">
        <button
          v-for="key in options.filter((k) => k !== 'RESCHEDULE')"
          :key="key"
          :class="{ primary: ['ACCEPT', 'SUBMIT', 'APPROVE'].includes(key), danger: key === 'CANCEL' }"
          :disabled="blocked || (key !== 'ACCEPT' && !note.trim())"
          @click="act(key)"
        >
          {{ actionName(task, key) }}
        </button>
      </div>
      <details v-if="options.includes('RESCHEDULE')">
        <summary>变更期限</summary>
        <div class="row">
          <label
            >新期限（留空取消）<input type="date" v-model="due" min="1000-01-01" max="9999-12-31"
          /></label>
          <button :disabled="blocked || !note.trim() || due === (task.due || '')" @click="act('RESCHEDULE')">
            调整期限
          </button>
        </div>
        <small>请在上方说明调整原因。站内提醒按北京时间计算。</small>
      </details>
    </template>
    <p v-if="feedback" role="status">{{ feedback }}</p>
    <template v-if="!invitation">
      <BoardMaterials
        :task="task"
        :s="s"
        :owner="owner"
        :active="active"
        :busy="blocked"
        ref="files"
        @save="save"
        @refresh="$emit('refresh')"
      />
      <h3>处理历史</h3>
      <BoardHistory :task="task" />
    </template>
  </section>
</template>
<script setup>
import { computed, ref, watch } from 'vue'
import request from '@/api/request'
import { useUserStore } from '@/store/user'
import { permitted, actionName, isClosed, taskDue, stages, messageOf } from './board'
import BoardHistory from './BoardHistory.vue'
import BoardMaterials from './BoardMaterials.vue'
const props = defineProps({ s: Object, task: Object, active: Boolean, today: String, refreshing: Boolean })
const emit = defineEmits(['refresh', 'back', 'declined', 'saving', 'reassign'])
const user = useUserStore()
const me = computed(() => user.userInfo.userId)
const owner = computed(() => props.task.ownerId === me.value)
const invitation = computed(() => props.task.stage === 'OFFERED' && !owner.value)
const options = computed(() => permitted(props.task, me.value))
const busy = ref(false),
  feedback = ref(''),
  changed = ref(false),
  note = ref(''),
  due = ref(props.task.due || ''),
  files = ref()
const blocked = computed(() => busy.value || changed.value || props.refreshing)
let applied = 0
function hasDraft() {
  return !!note.value.trim() || due.value !== (props.task.due || '') || files.value?.hasDraft()
}
watch(
  () => props.task,
  (now, old) => {
    if (now.revision === old.revision) return
    const editingDate = due.value !== (old.due || '')
    if (now.revision !== applied && (note.value.trim() || editingDate || files.value?.hasDraft()))
      changed.value = true
    if (!editingDate || applied === now.revision) due.value = now.due || ''
    applied = 0
  },
)
function act(action) {
  const label = actionName(props.task, action)
  if (
    !confirm(
      '确认' +
        label +
        '？' +
        (action === 'CANCEL'
          ? '其他参与人将失去访问权限。'
          : action === 'DECLINE'
            ? '拒收后将不再显示此任务。'
            : '本次操作会记入案件历史。'),
    )
  )
    return
  save({
    url: '/user/board/' + props.task.id,
    data: { action, note: note.value.trim(), due: due.value || null },
    done: () => {
      note.value = ''
    },
  })
}
async function save({ url, data, remove, done }) {
  if (blocked.value) return
  busy.value = true
  emit('saving', true)
  feedback.value = ''
  const revision = props.task.revision
  try {
    if (remove) await request.delete(url, { params: { revision }, quiet: true })
    else await request.post(url, { ...data, revision }, { quiet: true })
    applied = revision + 1
    done?.()
    feedback.value = '已保存'
    if (data?.action === 'DECLINE') emit('declined')
    else emit('refresh')
  } catch (e) {
    feedback.value = messageOf(e, '提交结果未知，请刷新核对')
    if ([404, 409, 403].includes(e.response?.status)) emit('refresh')
  } finally {
    busy.value = false
    emit('saving', false)
  }
}
defineExpose({ hasDraft })
</script>
<style scoped>
.heading {
  justify-content: space-between;
  margin-top: 0;
}
.summary,
.conflict {
  background: #f2f7f5;
  border-radius: 10px;
  padding: 14px;
  margin: 12px 0;
}
.conflict {
  background: #fff2d2;
}
button.danger {
  color: #98432d;
}
strong {
  color: #066455;
}
</style>
