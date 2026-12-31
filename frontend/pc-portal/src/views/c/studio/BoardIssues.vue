<template>
  <div class="issues" v-if="total || editor">
    <ReviewSummary v-if="total" :task="task" />
    <div class="row line">
      <h3>复核意见</h3>
      <span v-if="isClosed(task)">任务已关闭，以下为历史记录</span>
      <span v-else>{{ counts.unanswered }} 待答复 · {{ counts.answered }} 待确认</span>
    </div>
    <div class="row">
      <button :aria-pressed="!resolved" :disabled="locked" @click="load(1, false)">
        未确认 {{ total - counts.resolved }}
      </button>
      <button :aria-pressed="resolved" :disabled="locked || !counts.resolved" @click="load(1, true)">
        已确认 {{ counts.resolved }}
      </button>
    </div>
    <p v-if="!data.items.length">当前没有待处理的复核意见。</p>
    <article v-for="item in data.items" :key="item.id">
      <small>意见 #{{ item.id }} · 版本 {{ item.raisedRevision }} 提出　{{ item.updatedAt }}</small>
      <div class="row line">
        <strong>{{ item.question }}</strong><span class="tag">{{ states[item.state] }}</span>
      </div>
      <div v-if="anchor(item.question)">
        <button v-if="task.files.some(m => m.id === anchor(item.question).id)" :disabled="busy"
          @click="$emit('locate', anchor(item.question), $event.currentTarget)">定位原段</button>
        <small v-else>材料已移除或当前无权查看</small>
      </div>
      <pre v-if="item.reply">{{ item.state === 'OPEN' ? '上次答复' : '经办答复' }}　{{ item.reply }}</pre>
      <pre v-if="item.feedback"
        >{{ item.state === 'RESOLVED' ? '确认说明' : '补充要求' }}　{{ item.feedback }}</pre>
      <button v-if="canReply" :disabled="locked" @click="start(item, 'REPLY')">
        {{ item.reply && item.state === 'ANSWERED' ? '修改答复' : '答复意见' }}
      </button>
      <div class="row" v-if="canConfirm && item.state === 'ANSWERED'">
        <button :disabled="locked" class="primary" @click="start(item, 'RESOLVE')">确认该条</button>
        <button :disabled="locked" @click="start(item, 'REVISE')">要求再补充</button>
      </div>
    </article>
    <div class="row" v-if="page > 1 || data.more">
      <button @click="load(page - 1)" :disabled="locked || page <= 1">上一页</button> 第 {{ page }} 页
      <button @click="load(page + 1)" :disabled="locked || !data.more">下一页</button>
    </div>
    <p v-if="error" role="alert">{{ error }}</p>
    <form v-if="editor" @submit.prevent="submit" class="response" ref="box">
      <strong>意见 #{{ editor.id }}　{{ editor.question }}</strong>
      <label
        >{{ labels[editor.action] }}
        <textarea
          v-model="text"
          :maxlength="editor.action === 'REPLY' ? 2000 : 1000"
          :disabled="busy"
          rows="2"
        ></textarea>
      </label>
      <small v-if="editor.action === 'REVISE'">将整项任务退回给经办人，已确认的其他意见不受影响。</small>
      <small v-if="!available">当前状态已变化，请核对处理记录，保留需要的文字后取消编辑。</small>
      <div class="row">
        <button
          class="primary"
          :disabled="busy || !available || (editor.action !== 'RESOLVE' && !text.trim())"
        >
          {{ commands[editor.action] }}
        </button>
        <button type="button" @click="clear" :disabled="busy">取消编辑</button>
      </div>
    </form>
  </div>
</template>
<script setup>
import { computed, nextTick, ref } from 'vue'
import ReviewSummary from './ReviewSummary.vue'
import { anchor } from './paragraphs'
import { isClosed } from './board'
import { useTaskPage } from './useTaskPage'
const props = defineProps({ task: Object, me: Number, busy: Boolean })
const emit = defineEmits(['save', 'refresh', 'locate'])
const { page, data, resolved, load, error, loading, endpoint } = useTaskPage(props, emit, 'issues')
const counts = computed(() => props.task.issues.counts)
const total = computed(() => counts.value.unanswered + counts.value.answered + counts.value.resolved)
const states = { OPEN: '待答复', ANSWERED: '待确认', RESOLVED: '已确认' }
const labels = { REPLY: '逐条答复', RESOLVE: '确认说明（选填）', REVISE: '补充要求' }
const commands = { REPLY: '提交答复', RESOLVE: '确认意见已解决', REVISE: '退回并要求补充' }
const canReply = computed(
  () => !resolved.value && props.me === props.task.handlerId && props.task.stage === 'RETURNED',
)
const canConfirm = computed(
  () => !resolved.value && props.me === props.task.reviewerId && props.task.stage === 'REVIEW',
)
const editor = ref(null),
  text = ref(''),
  box = ref()
const available = computed(() => (editor.value?.action === 'REPLY' ? canReply.value : canConfirm.value))
const locked = computed(() => props.busy || loading.value || !!editor.value)
async function start(item, action) {
  editor.value = { id: item.id, action, question: item.question }
  text.value = action === 'REPLY' && item.state === 'ANSWERED' ? item.reply : ''
  await nextTick()
  box.value?.querySelector('textarea')?.focus()
}
function clear() {
  editor.value = null
  text.value = ''
}
function submit() {
  if (props.busy || !editor.value || !available.value) return
  const { id, action } = editor.value
  emit('save', { url: endpoint.value + '/' + id, data: { action, note: text.value.trim() }, done: clear })
}
defineExpose({ hasDraft: () => !!editor.value })
</script>
<style scoped>
.issues {
  background: #f5f9f7;
  border: 1px solid #dbe9e5;
  padding: 14px 18px;
  border-radius: 12px;
  margin: 16px 0;
}
.issues h3,
.issues .line {
  margin: 0;
}
.line {
  justify-content: space-between;
}
.line strong {
  flex: 1 1 65%;
}
.tag {
  color: #07594f;
  background: #dcefe7;
  padding: 2px 9px;
  border-radius: 12px;
  font-size: 13px;
}
.issues article {
  padding: 14px 0;
}
.issues article button {
  margin-top: 8px;
}
.response {
  background: white;
  padding: 12px;
  border-radius: 8px;
}
.response label {
  display: block;
  margin-top: 10px;
}
</style>
