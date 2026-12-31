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
    <p v-if="owner && (task.handlerSealed || task.reviewerSealed)" class="conflict">
      已关闭{{
        task.handlerSealed && task.reviewerSealed
          ? '经办人和复核人'
          : task.handlerSealed
            ? '经办人'
            : '复核人'
      }}的访问。 历史记录和工时已保留，继续办理请另建任务。
    </p>
    <p v-if="invitation">请先核对发起人和任务。接收后可查阅办理说明、操作记录和已授权的材料。</p>
    <pre v-else-if="task.brief" class="summary">{{ task.brief }}</pre>
    <p v-if="isClosed(task)">任务已停止共享。发起人可查阅过往记录。</p>
    <button v-if="owner && isClosed(task)" class="primary" @click="$emit('reassign')">重新分派</button>
    <div v-if="changed" role="alert" class="conflict">
      其他设备或成员更新了任务。请核对最新记录后再提交，本页草稿已保留。
      <button @click="changed = false">已核对新版本</button>
    </div>
    <SharedReview v-if="task.issues" ref="shared" :task="task" :active="active" :busy="blocked" @refresh="$emit('refresh')" />
    <BoardIssues
      v-if="task.issues"
      ref="issues"
      @locate="(anchor, from) => files?.locate(anchor, from)"
      :task="task"
      :me="me"
      :busy="blocked"
      @save="save"
      @refresh="$emit('refresh')"
    />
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
      <div v-if="annotation" class="annotation">
        <strong>材料 #{{ annotation.id }} · 第{{ annotation.number }}段</strong>
        <label>段落批注<input ref="annotationInput" v-model="annotation.text" maxlength="950" @keydown.enter.prevent="appendIssue"></label>
        <small>意见会保留在任务记录中。请勿复制受限原文。加入后随退回补查一起提交。</small>
        <p v-if="annotation.error" role="alert">{{ annotation.error }}</p>
        <div class="row">
          <button :disabled="blocked || !annotation.text.trim() || !options.includes('RETURN')" @click="appendIssue">加入复核意见</button>
          <button @click="annotation = null">取消批注</button>
        </div>
      </div>
      <label v-if="options.includes('RETURN') || draftIssues" class="tracking">
        逐条复核意见（选填，每行一条）
        <textarea
          v-model="draftIssues"
          rows="2"
          maxlength="12012"
          :disabled="busy"
          placeholder="最多 12 条。退回后经办人逐条答复，复核人逐条确认。"
        ></textarea>
        <small>填写后只能随“退回补查”提交。留空时仅记录上方的退回说明。</small>
      </label>
      <p v-if="options.includes('SUBMIT') && task.issues?.counts.unanswered">
        还有 {{ task.issues.counts.unanswered }} 条意见未答复，全部答复后方可提交。
      </p>
      <p v-if="options.includes('APPROVE') && task.pendingReviews">请先逐条确认复核意见再通过。</p>
      <div class="row">
        <button
          v-for="key in options.filter((k) => k !== 'RESCHEDULE')"
          :key="key"
          :class="{ primary: ['ACCEPT', 'SUBMIT', 'APPROVE'].includes(key), danger: key === 'CANCEL' }"
          :disabled="disabled(key)"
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
          <button :disabled="disabled('RESCHEDULE') || due === (task.due || '')" @click="act('RESCHEDULE')">
            调整期限
          </button>
        </div>
        <small>请在上方说明调整原因。站内提醒按北京时间计算。</small>
      </details>
    </template>
    <p v-if="feedback" role="status">{{ feedback }}</p>
    <template v-if="!invitation">
      <BoardTime
        v-if="task.effort"
        ref="time"
        :task="task"
        :me="me"
        :busy="blocked"
        :today="today"
        @save="save"
        @refresh="$emit('refresh')"
      />
      <BoardMaterials
        :task="task"
        :s="s"
        :owner="owner"
        :active="active"
        :busy="blocked"
        ref="files"
        :review="options.includes('RETURN')"
        @annotate="annotate"
        @save="save"
        @refresh="$emit('refresh')"
      />
      <h3>处理历史</h3>
      <BoardHistory :task="task" />
    </template>
  </section>
</template>
<script setup>
import { paragraphIssue } from './paragraphs'
import { computed, nextTick, ref, watch } from 'vue'
import request from '@/api/request'
import { useUserStore } from '@/store/user'
import { permitted, actionName, isClosed, taskDue, stages, messageOf } from './board'
import BoardHistory from './BoardHistory.vue'
import SharedReview from './SharedReview.vue'
import BoardIssues from './BoardIssues.vue'
import BoardTime from './BoardTime.vue'
import { trackedIssues } from './team'
import BoardMaterials from './BoardMaterials.vue'
const props = defineProps({ s: Object, task: Object, active: Boolean, today: String, refreshing: Boolean })
const emit = defineEmits(['refresh', 'back', 'declined', 'saving', 'reassign'])
const user = useUserStore()
const me = computed(() => user.userInfo.userId)
const owner = computed(() => props.task.ownerId === me.value)
const invitation = computed(
  () => props.task.stage === 'OFFERED' && props.task.handlerId === me.value && !owner.value,
)
const options = computed(() => permitted(props.task, me.value))
const busy = ref(false),
  feedback = ref(''),
  changed = ref(false),
  note = ref(''),
  due = ref(props.task.due || ''),
  files = ref(),
  shared = ref(),
  issues = ref(),
  time = ref(),
  draftIssues = ref('')
const blocked = computed(() => busy.value || changed.value || props.refreshing)
const annotation = ref(null), annotationInput = ref()
async function annotate(id, number) {
  if (annotation.value?.text.trim() && !confirm('替换尚未加入复核意见的批注？')) return
  annotation.value = { id, number, text: '', error: '' }
  await nextTick()
  annotationInput.value?.focus()
  annotationInput.value?.scrollIntoView({ block: 'center' })
}
function appendIssue() {
  if (blocked.value || !options.value.includes('RETURN')) return
  const { id, number, text } = annotation.value
  try {
    const next = trackedIssues(draftIssues.value + '\n' + paragraphIssue(id, number, text))
    draftIssues.value = next.join('\n')
    annotation.value = null
  } catch (e) {
    annotation.value.error = e.message
  }
}
let applied = 0
function hasSubDraft() {
  return (
    !!annotation.value || !!draftIssues.value.trim() ||
    issues.value?.hasDraft() ||
    time.value?.hasDraft() ||
    files.value?.hasDraft()
  )
}
function hasDraft() {
  return shared.value?.hasDraft() || !!note.value.trim() || due.value !== (props.task.due || '') || hasSubDraft()
}
function disabled(key) {
  if (shared.value?.hasDraft() || annotation.value || blocked.value || (key !== 'ACCEPT' && !note.value.trim())) return true
  if (issues.value?.hasDraft() || (key !== 'RETURN' && draftIssues.value.trim())) return true
  if (key === 'SUBMIT' && props.task.issues?.counts.unanswered) return true
  return key === 'APPROVE' && !!props.task.pendingReviews
}
watch(
  () => props.task,
  (now, old) => {
    if (now.revision === old.revision) return
    const editingDate = due.value !== (old.due || '')
    if (now.revision !== applied && (note.value.trim() || editingDate || hasSubDraft())) changed.value = true
    if (!editingDate || applied === now.revision) due.value = now.due || ''
    applied = 0
  },
)
function act(action) {
  if (disabled(action)) return
  let items
  try {
    if (action === 'RETURN') items = trackedIssues(draftIssues.value)
  } catch (e) {
    feedback.value = e.message
    return
  }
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
    data: { action, note: note.value.trim(), due: due.value || null, issues: items },
    done: () => {
      note.value = ''
      draftIssues.value = ''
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
.annotation,
.tracking {
  display: block;
  background: #f2f7f5;
  border-radius: 9px;
  padding: 14px;
  margin-bottom: 12px;
}
.tracking textarea {
  min-height: 65px;
}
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
