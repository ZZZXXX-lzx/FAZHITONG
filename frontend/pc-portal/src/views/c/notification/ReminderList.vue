<template>
  <section class="reminder-area" aria-label="日程提醒" :aria-busy="loading">
    <div class="ranges" role="group" aria-label="按时间筛选">
      <button v-for="(label, key) in windows" :key="key" :class="key" :disabled="busy"
        :aria-pressed="state.view === key" @click="emit('move', { view: key })">
        <span>{{ label }}</span>
        <b>{{ loading ? '…' : counts?.[key] ?? '—' }}</b>
      </button>
    </div>
    <section class="fzt-panel">
      <div class="filters">
        <div class="kinds" v-if="kinds.length > 2" role="group" aria-label="提醒来源">
          <button v-for="kind in kinds" :key="kind" :aria-pressed="state.kind === kind" :disabled="busy"
            @click="emit('move', { kind })">{{ sources[kind] || '全部来源' }}</button>
        </div>
        <span class="fzt-sub" v-else>个人安排</span>
        <span class="fzt-sub" v-if="summary">{{ today }} · 北京时间</span>
      </div>
      <p v-if="state.view === 'LATER'" class="note">延后的提醒将在指定日期重新出现。事项改期或版本更新后，按最新安排重新判断。</p>
      <p v-else class="note">{{ rangeText }} 已延后的事项单独列出。</p>
      <el-skeleton v-if="loading" animated :rows="5" />
      <div v-else-if="error" class="empty" role="alert">
        <h3>提醒加载失败</h3>
        <el-button @click="load">重新加载</el-button>
      </div>
      <template v-else-if="rows.length">
        <article v-for="row in rows" :key="row.kind + row.id" :aria-label="row.title">
          <div class="when" :class="{ late: row.itemDate < today, today: row.itemDate === today }">
            <strong>{{ dayLabel(row.itemDate).split(' ')[0] }}</strong>
            <small>{{ relative(row) }}</small>
          </div>
          <div class="body">
            <div class="meta">
              <span class="tag" :class="row.kind">{{ sources[row.kind] }}</span>
              <span v-if="row.startTime">{{ row.startTime }}</span>
              <span v-else-if="row.kind === 'EVENT'">全天</span>
              <span v-if="row.remindOn" class="next">{{ row.remindOn }} 再提醒</span>
            </div>
            <h3><router-link :to="reminderLink(row, state)">{{ row.title }}</router-link></h3>
            <p v-if="row.linkedTitle">{{ row.linkedTitle }}</p>
          </div>
          <div class="actions">
            <el-button v-if="row.remindOn" link :disabled="busy" @click="change(row, null)">恢复提醒</el-button>
            <el-button v-else-if="row.itemDate > today" link :disabled="busy" @click="dialog.open(row)">延后提醒</el-button>
            <router-link :to="reminderLink(row, state)" class="go">{{ action[row.kind] || '查看安排' }} ›</router-link>
          </div>
        </article>
        <footer>
          <span>{{ windows[state.view] }} · 共 {{ total }} 项</span>
          <el-pagination v-if="total > size" small layout="prev, pager, next" :pager-count="5"
            :current-page="page" :total="total" :page-size="size" @current-change="p => emit('move', {}, p)" />
        </footer>
      </template>
      <div v-else class="empty">
        <el-icon><Calendar /></el-icon>
        <h3>{{ empty }}</h3>
        <el-button v-if="state.kind !== 'ALL' || state.view !== 'OPEN'" @click="emit('move', { kind: 'ALL', view: 'OPEN' })">查看全部提醒</el-button>
        <router-link v-else-if="counts?.LATER" to="/notifications?tab=reminders&view=LATER">查看已延后事项 ›</router-link>
        <router-link v-else to="/agenda">查看完整日程 ›</router-link>
      </div>
    </section>
    <SnoozeDialog ref="dialog" :today="today" :saving="busy" @change="change" />
  </section>
</template>

<script setup>
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { Calendar } from '@element-plus/icons-vue'
import { ElMessage } from 'element-plus'
import { agendaApi } from '@/api'
import { useAppStore } from '@/store/app'
import { useBusinessDay } from '@/composables/useBusinessDay'
import { usePagedQuery } from '@/composables/usePagedQuery'
import { dayLabel, kindsFor, sources } from '@/utils/agenda'
import { reminderLink, snoozeChange, windowsFor } from '@/utils/inbox'
import SnoozeDialog from './SnoozeDialog.vue'

const props = defineProps({ state: Object, role: String })
const emit = defineEmits(['move'])
const app = useAppStore()
const dialog = ref(null), busy = ref(false), summary = ref(null)
const localDay = useBusinessDay(() => { dialog.value?.close(); load() })
const today = computed(() => summary.value?.today || localDay.value)
const kinds = computed(() => kindsFor(props.role))
const windows = computed(() => windowsFor(props.role))
const action = { BOARD: '查看任务日程', TASK: '办理待办', OBLIGATION: '跟进履约', CONTRACT: '查看到期日', IP: '查看到期日' }
const counts = computed(() => {
  if (!summary.value) return null
  const { overdue, today, upcoming, later } = summary.value.counts
  return { OPEN: overdue + today + upcoming, OVERDUE: overdue, TODAY: today, UPCOMING: upcoming, LATER: later }
})
const rangeText = computed(() => {
  if (props.state.view === 'OVERDUE') return '只显示已过截止日且仍待我处理的任务和履约事项。'
  const company = kinds.value.includes('OBLIGATION')
  return '安排和待办显示未来 7 天（含今天）。团队任务仅列当前待我处理的事项，延后日程提醒不会暂停站内消息。' +
    (company ? '履约按节点设置提前提醒，合同和知识产权提前 30 天提醒。' : '') +
    '未办结的逾期项会保留。'
})
const empty = computed(() => ({
  OVERDUE: '暂无逾期事项', TODAY: '今天暂无提醒', UPCOMING: '近期没有待提醒的事项', LATER: '还没有延后的提醒',
}[props.state.view] || '当前范围没有待提醒的事项'))

const { rows, total, page, size, loading, error, load: fetchPage } = usePagedQuery(async params => {
  const { kind, view } = props.state
  const { records, ...details } = await agendaApi.reminders({ kind, view, ...params })
  return { ...records, details }
}, 8)
let active = true
function relative(row) {
  const date = row.itemDate
  if (date === today.value) return row.kind === 'EVENT' ? '今天' : '今天到期'
  const days = Math.round((Date.parse(date) - Date.parse(today.value)) / 86400000)
  return days < 0 ? '逾期 ' + (-days) + ' 天' : days === 1 ? '明天' : days + ' 天后'
}
async function load(options) {
  const silent = options?.silent === true
  const result = await fetchPage(props.state.page, silent)
  if (silent && !result) return
  if (result) {
    summary.value = result.details
    if (result.page !== props.state.page) emit('move', {}, result.page)
  } else if (error.value) summary.value = null
  if (active && result) app.refreshInbox()
  return !!result
}

async function change(row, next) {
  if (busy.value) return
  busy.value = true
  try {
    await agendaApi.snooze(snoozeChange(row, next))
    if (!active) return
    ElMessage.success(next ? '已延后至 ' + next + '，原日期不变' : '已恢复提醒')
    dialog.value.close()
    await load()
  } catch (e) {
    if (active && [404, 409].includes(e?.response?.status)) {
      dialog.value.close()
      await load()
    }
  } finally { busy.value = false }
}
watch(() => props.state, load, { immediate: true })
onBeforeUnmount(() => { active = false })
defineExpose({ load, loading, busy })
</script>

<style scoped src="./reminders.css"></style>
