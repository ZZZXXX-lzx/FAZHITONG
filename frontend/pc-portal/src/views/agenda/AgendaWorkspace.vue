<template>
  <div class="agenda">
    <nav class="crumb">
      <router-link v-if="role === 'LAWYER'" to="/lawyer">‹ 律师工作台</router-link>
      <router-link v-else-if="role === 'ENTERPRISE'" to="/enterprise">‹ 企业工作台</router-link>
      <router-link v-else to="/mine">‹ 个人中心</router-link>
      <span>北京时间</span>
    </nav>
    <div class="fzt-heading">
      <div><h1>我的日程</h1><p>{{ intro }}</p></div>
      <div class="fzt-actions">
        <el-button :icon="Refresh" circle aria-label="刷新日程" :loading="loading" @click="read" />
        <el-button :icon="Download" :disabled="!total || dirty || loading || filters.view === 'UNDATED' || busy"
          @click="exporter.open(criteria, scope, total)">导出日历</el-button>
        <el-button type="primary" :icon="Plus" :disabled="cannotAdd"
          @click="add">{{ addTeam ? '新建团队任务' : '新建日程' }}</el-button>
      </div>
    </div>
    <el-result v-if="invalid" class="fzt-panel" title="日程链接无效" sub-title="请从本人的案件或合同进入。">
      <template #extra><el-button type="primary" @click="clear">返回全部日程</el-button></template>
    </el-result>
    <template v-else>
      <div v-if="filters.itemId" class="context">
        <span>已定位提醒 · {{ sources[filters.kind] }} #{{ filters.itemId }}</span>
        <div class="fzt-actions">
          <el-button link type="primary" @click="apply({ kind: 'ALL' })">查看当天全部</el-button>
          <router-link :to="backToReminders(previousFilters, role)">返回提醒</router-link>
        </div>
      </div>
      <div v-if="hasLinked" class="context">
        <span>{{ filters.caseId ? '案件' : '合同' }} · #{{ filters.caseId || filters.contractId }}　{{ summary?.linkedTitle }}</span>
        <el-button link type="primary" @click="apply({ caseId: null, contractId: null })">取消限定</el-button>
      </div>
      <section class="metrics" aria-label="日程概览" :style="{ '--count': tabs.length }">
        <button v-for="[view, text, field] in tabs" type="button" :key="view" :class="view"
          @click="byView(view)" :aria-pressed="filters.view === view">
          <span>{{ text }}</span><strong>{{ loading ? '…' : summary?.counts[field] ?? '—' }}</strong>
        </button>
      </section>
      <form class="filters" @submit.prevent="search">
        <div v-if="kinds.length > 2" class="types" aria-label="按来源筛选">
          <button v-for="kind in kinds" type="button" :key="kind" :aria-pressed="filters.kind === kind"
            @click="apply({ kind })">{{ sources[kind] || '全部来源' }}</button>
        </div>
        <div class="search">
          <el-input v-model="keyword" :prefix-icon="Search" clearable maxlength="100"
            aria-label="搜索日程" placeholder="搜索事项、地点或关联名称" @clear="search" />
          <el-button type="primary" native-type="submit">查询</el-button>
          <el-button @click="clear">重置</el-button>
        </div>
      </form>
      <p v-if="dirty" class="note" role="status">搜索词已修改，查询后会更新日程和导出范围。</p>
      <p v-else-if="filters.kind === 'BOARD'" class="note">仅显示轮到我接收、办理或复核的任务。移交后会转到下一位处理人的日程。</p>
      <p v-else-if="filters.view === 'OVERDUE'" class="note">仅统计到期日早于今天、仍待处理的待办或履约节点。</p>
      <div class="columns">
        <AgendaMonth :view="filters.view" :month="filters.month" :day="filters.day" :today="today" :kinds="kinds"
          :days="loading ? [] : summary?.days" @month="byMonth" @day="byDay" />
        <section class="list fzt-panel" aria-label="日程明细" :aria-busy="loading">
          <div class="list-head">
            <div>
              <h2>{{ label }}</h2>
              <span class="fzt-sub" aria-live="polite">{{ loading ? '正在读取' : error ? '读取失败' : '共 ' + total + ' 项' }}</span>
            </div>
            <el-button v-if="filters.view === 'DAY'" type="primary" plain :disabled="cannotAdd" @click="add">在这天新建</el-button>
          </div>
          <el-skeleton v-if="loading" animated :rows="5" />
          <div v-else-if="error" role="alert" class="retry">
            <p>无法加载日程，请重试或检查关联资料是否仍可访问。</p>
            <el-button @click="read">重新加载</el-button>
            <el-button v-if="hasLinked" type="primary" @click="clear">返回全部日程</el-button>
          </div>
          <AgendaItems v-else-if="rows.length" :rows="rows" :today="today" :busy="busy" :query="query"
            @edit="row => editor.open(row)" @complete="complete" @remove="remove" />
          <el-empty v-else :image-size="80" :description="emptyTitle">
            <router-link v-if="filters.itemId" to="/notifications?tab=reminders">查看最新提醒</router-link>
            <el-button v-else-if="applied || filters.kind !== 'ALL'" plain @click="resetSearch">清除筛选</el-button>
            <el-button v-else-if="filters.view !== 'MONTH'" plain @click="byMonth(filters.month)">返回整月</el-button>
            <el-button v-else plain type="primary" :disabled="cannotAdd" @click="add">添加安排</el-button>
          </el-empty>
          <el-pagination v-if="total > size && !loading" small layout="prev, pager, next" :pager-count="5"
            :page-size="size" :current-page="page" :total="total" @current-change="index => apply({}, index)" />
        </section>
      </div>
    </template>
    <AgendaEditor ref="editor" :role="role" @saved="onSaved" @conflict="changed" />
    <AgendaExport ref="exporter" />
    <ObligationProgress v-if="kinds.includes('OBLIGATION')" ref="progress" :today="today" @changed="changed" />
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, ref } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import { Download, Search, Plus, Refresh } from '@element-plus/icons-vue'
import { agendaApi, consultationApi } from '@/api'
import { useAppStore } from '@/store/app'
import { backToReminders } from '@/utils/inbox'
import { sources } from '@/utils/agenda'
import { useAgenda } from './useAgenda'
import AgendaMonth from './AgendaMonth.vue'
import AgendaItems from './AgendaItems.vue'
import AgendaEditor from './AgendaEditor.vue'
import AgendaExport from './AgendaExport.vue'
import ObligationProgress from '../enterprise/obligations/ObligationProgress.vue'

const props = defineProps({ role: String })
const app = useAppStore()
const router = useRouter()
const previousFilters = window.history.state?.reminderReturn
const editor = ref(null), exporter = ref(null), progress = ref(null), busy = ref(false)
const { read, keyword, applied, summary, filters, today, kinds, tabs, label, dirty, hasLinked, invalid,
  rows, size, page, total, loading, error, apply, byMonth, byDay, byView, search, clear, saved, query,
  scope, criteria } = useAgenda(props.role)
const cannotAdd = computed(() => invalid.value || busy.value || (hasLinked.value && (!summary.value || loading.value)))
const addTeam = computed(() => filters.value.kind === 'BOARD' ||
  (filters.value.view === 'UNDATED' && !kinds.value.includes('TASK')))
const intro = computed(() => ({
  LAWYER: '查看庭审与会面安排，跟进案件待办与团队任务。',
  ENTERPRISE: '查看团队任务、个人安排、合同履约和台账到期日。',
}[props.role] || '安排会面、材料提交，跟进团队任务。'))
const emptyTitle = computed(() => {
  if (filters.value.itemId) return '此项已处理、改期或不可用'
  if (filters.value.kind !== 'ALL' || applied.value) return '未找到符合筛选条件的日程'
  return { DAY: '当天暂无安排', MONTH: '本月暂无安排', WEEK: '未来 7 天暂无安排',
    OVERDUE: '暂无逾期待处理事项', UNDATED: '暂无未定日期的待办' }[filters.value.view]
})
let active = true

function changed() {
  if (!active) return
  app.refreshInbox()
  return read()
}
function onSaved(item) {
  if (!active) return
  app.refreshInbox()
  return saved(item)
}
function add() {
  if (cannotAdd.value) return
  const { caseId, contractId, month, day, kind, view } = filters.value
  if (addTeam.value) {
    return router.push({ name: 'Studio', query: { ...query.value, tab: 'board', from: 'agenda', newTask: '1' } })
  }
  const date = day || (view === 'WEEK' || today.value.startsWith(month) ? today.value : month + '-01')
  const task = kind === 'TASK' || view === 'UNDATED'
  editor.value.open(null, view === 'UNDATED' ? null : date,
    { caseId, contractId, linkedTitle: summary.value?.linkedTitle }, task ? 'TASK' : 'EVENT')
}
function resetSearch() {
  keyword.value = applied.value = ''
  apply({ kind: 'ALL' })
}
async function changeRow(row, deleting) {
  if (busy.value) return
  busy.value = true
  try {
    if (deleting) {
      await ElMessageBox.confirm('将删除个人安排“' + row.title + '”。关联资料会保留。', '删除日程', {
        confirmButtonText: '确认删除', cancelButtonText: '取消', type: 'warning',
      })
      if (!active) return
      await agendaApi.remove(row)
    } else {
      await consultationApi.setTaskDone(row, true)
    }
    if (active) {
      ElMessage.success(deleting ? '日程已删除' : '待办已完成，可在律师工作台恢复')
      await changed()
    }
  } catch (e) {
    if (active && [404, 409].includes(e?.response?.status)) await changed()
  } finally { busy.value = false }
}
function remove(row) { changeRow(row, true) }
function complete(row) {
  if (row.kind === 'TASK') return changeRow(row, false)
  progress.value.open({ ...row, contractTitle: row.linkedTitle, dueDate: row.itemDate }, 'COMPLETE')
}
onBeforeUnmount(() => { active = false })
</script>

<style scoped>
.agenda { width: min(1180px, calc(100% - 48px)); margin: 18px auto 56px; overflow-wrap: anywhere; }
.crumb, .context, .filters, .list-head { display: flex; justify-content: space-between; align-items: center; gap: 12px; }
.crumb { font-size: 14px; color: var(--green); margin-bottom: 16px; }
.crumb span { color: var(--muted); font-size: 13px; }
.context { flex-wrap: wrap; padding: 10px 16px; background: #e3f2ed; color: var(--deep); font-weight: 500; border-radius: 9px; font-size: 14px; margin-bottom: 14px; }
.metrics { display: grid; grid-template-columns: repeat(var(--count),minmax(0,1fr)); border-radius: 14px; background: var(--deep); padding: 8px; gap: 7px; }
.metrics button, .types button { border: none; font: inherit; background: transparent; cursor: pointer; }
.metrics button { display: flex; justify-content: space-between; align-items: center; color: #dfefeb; border: 1px solid transparent; border-radius: 9px; padding: 15px 22px; font-size: 15px; }
.metrics button:hover { background: #ffffff12; }
.metrics button[aria-pressed=true] { background: #ffffff18; border-color: #ffffff40; }
.metrics strong { font-weight: 570; font-size: 26px; line-height: 1.25; color: #fff; }
.metrics .OVERDUE strong { color: #ffcf95; }
.filters { margin: 20px 0 15px; flex-wrap: wrap; }
.types, .search { display: flex; align-items: center; gap: 6px; }
.types { flex-wrap: wrap; }
.types button { font-size: 14px; color: var(--muted); border-radius: 6px; padding: 6px 10px; }
.types button[aria-pressed=true], .types button:hover { background: #dceee7; color: var(--deep); }
.search { width: min(410px,100%); }
.search .el-input { flex: 1; min-width: 0; }
.search .el-button { margin: 0; }
.note { margin: 0 0 14px; color: var(--muted); font-size: 13px; }
.columns { display: grid; grid-template-columns: minmax(330px, .9fr) minmax(0,1.4fr); align-items: start; gap: 20px; }
.list { padding: 20px 24px 14px; min-width: 0; }
.list-head h2 { font-weight: 600; font-size: 19px; }
.list-head > div { display: flex; flex-wrap: wrap; gap: 4px 10px; align-items: baseline; }
.retry { margin: 30px 0; color: var(--muted); text-align: center; }
.retry p { margin-bottom: 12px; }
.el-pagination { justify-content: center; margin-top: 12px; flex-wrap: wrap; }
@media (max-width: 860px) {
  .metrics button { padding: 11px; }
  .columns { grid-template-columns: minmax(0,1fr); gap: 14px; }
}
@media (max-width: 620px) {
  .agenda { width: calc(100% - 28px); margin: 12px auto 24px; }
  .crumb { margin-bottom: 8px; }
  .fzt-heading { align-items: flex-start; gap: 10px; margin-bottom: 14px; }
  .metrics { padding: 5px; gap: 2px; }
  .metrics button { font-size: 12px; padding: 9px 2px; flex-direction: column-reverse; gap: 3px; }
  .metrics strong { font-size: 20px; }
  .filters { margin: 12px 0; gap: 10px; }
  .search { width: 100%; }
  .search .el-button { padding-inline: 10px; }
  .types { gap: 4px; }
  .types button { font-size: 13px; padding: 5px 7px; }
  .list { padding: 14px; }
  .list-head h2 { font-size: 16px; }
}
</style>
