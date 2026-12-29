<template>
  <details class="time" v-if="task.stage !== 'OFFERED'">
    <summary>工时登记　{{ me === task.ownerId ? '本任务' : '本人' }} · {{ timeText(data.minutes) }}</summary>
    <small
      >{{
        me === task.ownerId
          ? '你可查看本任务所有参与人登记的工时。'
          : '仅展示本人的记录，案件发起人也能看到工时与说明。'
      }}
      仅本人可作废，撤回任务后停止变更。</small
    >
    <form v-if="!isClosed(task)" @submit.prevent="submit">
      <div class="row">
        <label
          >办理日期<input v-model="date" type="date" min="1000-01-01" :max="today" required :disabled="busy"
        /></label>
        <label
          >耗时（分钟）<input
            v-model.number="minutes"
            type="number"
            min="1"
            step="1"
            max="1440"
            required
            placeholder="如 45"
            :disabled="busy"
        /></label>
        <label
          >工时说明<input v-model="note" maxlength="300" placeholder="选填，不含敏感信息" :disabled="busy"
        /></label>
        <button class="primary" :disabled="busy || loading || !date || !minutes">登记本人工时</button>
      </div>
    </form>
    <p v-if="error" role="alert">{{ error }}</p>
    <article v-for="row in data.items" :key="row.id">
      <div class="row">
        <span>{{ row.workDate }}　{{ row.actorId === me ? '本人' : '账号 #' + row.actorId }}</span>
        <b>{{ timeText(row.minutes) }}</b>
        <small v-if="row.voided">已作废</small>
        <button
          v-else-if="row.actorId === me && !isClosed(task)"
          :disabled="busy || loading"
          @click="withdraw(row)"
        >
          作废工时
        </button>
      </div>
      <div v-if="row.note">{{ row.note }}</div>
    </article>
    <div v-if="page > 1 || data.more" class="row">
      <button @click="load(page - 1)" :disabled="busy || loading || page <= 1">上一页</button>第 {{ page }} 页
      <button @click="load(page + 1)" :disabled="busy || loading || !data.more">下一页</button>
    </div>
  </details>
</template>
<script setup>
import { ref, watch } from 'vue'
import { timeText } from './team'
import { isClosed } from './board'
import { useTaskPage } from './useTaskPage'
const props = defineProps({ task: Object, me: Number, today: String, busy: Boolean })
const emit = defineEmits(['save', 'refresh'])
const { page, data, load, error, loading, endpoint } = useTaskPage(props, emit, 'effort')
const minutes = ref(''),
  date = ref(props.today),
  note = ref('')
function hasDraft() {
  return minutes.value !== '' || !!note.value.trim() || date.value !== props.today
}
watch(
  () => props.today,
  (today, old) => {
    if (!minutes.value && !note.value.trim() && date.value === old) date.value = today
  },
)
function submit() {
  if (props.busy || !minutes.value || !date.value) return
  emit('save', {
    url: endpoint.value,
    data: { minutes: minutes.value, date: date.value, note: note.value.trim() },
    done: () => {
      minutes.value = note.value = ''
      date.value = props.today
    },
  })
}
function withdraw(row) {
  if (
    !confirm(
      '作废 ' + row.workDate + ' 的 ' + timeText(row.minutes) + ' 记录？作废后不再计入汇总，原记录保留。',
    )
  )
    return
  emit('save', { url: endpoint.value + '/' + row.id, remove: true })
}
defineExpose({ hasDraft })
</script>
<style scoped>
.time {
  margin-top: 16px;
}
.time form .row {
  align-items: flex-end;
}
.time article .row {
  margin: 0 0 4px;
}
.time summary {
  margin-bottom: 10px;
}
</style>
