<template>
  <el-skeleton v-if="!info && loading" :rows="8" animated />
  <el-result v-else-if="!info" class="fzt-panel" title="无法读取此案件" sub-title="案件可能已删除，或当前账号没有访问权限。">
    <template #extra><el-button @click="load">重新加载</el-button></template>
  </el-result>
  <template v-else>
    <header class="summary fzt-panel">
      <div class="title">
        <div class="identity">
          <div class="eyebrow">
            <span class="status">{{ statuses[matter.status] }}</span>
            <span>案件 #{{ caseId }}</span><span>{{ matter.createTime?.slice(0, 10) }} 建档</span>
            <span v-if="matter.closeTime">{{ matter.closeTime.slice(0, 10) }} 结案</span>
          </div>
          <h1>{{ matter.caseName }}</h1>
          <p class="party">{{ matter.clientName || '未登记当事人' }}<span v-if="matter.caseType"> · {{ matter.caseType }}</span></p>
          <router-link v-if="matter.linkedClientName" class="client" :to="{ path: '/lawyer/cases', query: { clientId: matter.clientId } }">
            {{ matter.linkedClientName !== matter.clientName ? '客户现名 ' + matter.linkedClientName + ' · ' : '' }}查看客户关联案件 ›
          </router-link>
        </div>
        <div class="fzt-actions">
          <el-button :icon="Refresh" circle aria-label="刷新案件" :loading="loading" @click="refresh" />
          <el-button :icon="Calendar" @click="$router.push({ name: 'Agenda', query: { caseId: String(caseId) } })">本案日程</el-button>
          <el-button :icon="EditPen" @click="$router.push({ path: '/lawyer/cases', query: { caseId: String(caseId) } })">管理案件</el-button>
        </div>
      </div>
      <details v-if="matter.description || matter.remark">
        <summary>案情与备注</summary>
        <p v-if="matter.description">{{ matter.description }}</p>
        <p v-if="matter.remark"><strong>备注</strong>　{{ matter.remark }}</p>
      </details>
      <el-alert v-if="error" title="概览更新失败，当前统计可能有变化，请刷新。" type="warning" :closable="false" />
      <div v-else class="figures" aria-label="案件概览">
        <button type="button" @click="jump('tasks')"><small>待处理</small><b>{{ counts.pending }}</b></button>
        <button type="button" :class="{ urgent: counts.overdue }" @click="jump('tasks')"><small>已逾期</small><b>{{ counts.overdue }}</b></button>
        <button type="button" @click="jump('feed')"><small>办案笔记</small><b>{{ counts.notes }}</b></button>
        <button type="button" @click="jump('files')"><small>关联文书</small><b>{{ counts.documents }}</b></button>
        <div class="due">
          <el-icon :size="20"><Calendar /></el-icon>
          <div><small>最早待办到期日</small><strong>{{ counts.nextDue || '暂无日期' }}</strong></div>
        </div>
      </div>
    </header>
    <div class="desk">
      <div class="main-pane">
        <div class="switcher" aria-label="案件内容">
          <button type="button" :aria-pressed="!showResearch" @click="showResearch = false">案件动态</button>
          <button type="button" :aria-pressed="showResearch" @click="showResearch = true">本案研究资料</button>
        </div>
        <CaseActivity v-show="!showResearch" id="feed" ref="activity" :case-id="caseId" @changed="load" />
        <ResearchShelf v-if="showResearch" ref="references" :case-id="caseId" />
      </div>
      <aside>
        <LawyerTasks id="tasks" ref="tasks" :case-id="caseId" @changed="changed">
          <template #checklist><CaseChecklist :case-id="caseId" :name="matter.caseName" @applied="imported" /></template>
        </LawyerTasks>
        <CaseDocuments id="files" ref="files" :case-id="caseId" @changed="changed" />
      </aside>
    </div>
  </template>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import { Calendar, EditPen, Refresh } from '@element-plus/icons-vue'
import { useBusinessDay } from '@/composables/useBusinessDay'
import { matterApi } from '@/api'
import LawyerTasks from '../home/LawyerTasks.vue'
import CaseActivity from './CaseActivity.vue'
import CaseDocuments from './CaseDocuments.vue'
import CaseChecklist from './CaseChecklist.vue'
import ResearchShelf from '../../c/research/ResearchShelf.vue'

const props = defineProps({ caseId: { type: Number, required: true } })
const statuses = { IN_PROGRESS: '承办中', CLOSED: '已结案', ARCHIVED: '已归档' }
const showResearch = ref(false), references = ref(null)
const info = ref(null), loading = ref(true), error = ref(false)
const matter = computed(() => info.value.matter), counts = computed(() => info.value.counts)
const activity = ref(null), tasks = ref(null), files = ref(null)
let version = 0
async function load() {
  const current = ++version
  loading.value = true
  try {
    const data = await matterApi.overview(props.caseId)
    if (current === version) { info.value = data; error.value = false }
  } catch (e) {
    if (current !== version) return
    error.value = true
    if ([401, 403, 404].includes(e.response?.status)) info.value = null
  } finally {
    if (current === version) loading.value = false
  }
}

function changed() { load(); activity.value?.load(1) }
function imported() { changed(); tasks.value?.pending() }
function refresh() { changed(); tasks.value?.load(); files.value?.load(); references.value?.refresh() }
async function jump(id) {
  if (id === 'feed') {
    showResearch.value = false
    activity.value?.notes()
    await nextTick()
  } else if (id === 'tasks') tasks.value?.pending()
  document.getElementById(id)?.scrollIntoView({ block: 'start' })
}
useBusinessDay(load)
onMounted(load)
onBeforeUnmount(() => { version++ })
</script>

<style scoped>
.summary { padding: 0; overflow: hidden; margin-bottom: 18px; }
.title { display: flex; justify-content: space-between; gap: 16px; padding: 24px 28px; background: var(--deep); color: #fff; }
.identity { min-width: 0; }
.eyebrow { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 14px; font-size: 13px; color: #d2e5df; }
.status { font-weight: 600; color: #ffe1a3; border: 1px solid #dabc7c88; border-radius: 5px; padding: 1px 9px; }
h1 { font-size: 27px; line-height: 1.42; margin: 10px 0 4px; letter-spacing: .015em; }
.party { color: #e8f3ef; }
.client { display: inline-block; color: #b0dfd3; font-size: 13px; margin-top: 5px; }
.client:hover { text-decoration: underline; }
.title .fzt-actions { flex-shrink: 0; align-self: flex-start; }
.title .el-button { background: #ffffff12; border-color: #ffffff75; color: white; }
.title .el-button:hover { background: #ffffff32; }
details { font-size: 14px; border-bottom: 1px solid var(--line); padding: 12px 28px; }
details p { white-space: pre-wrap; margin-top: 8px; }
summary { cursor: pointer; color: var(--green); font-weight: 600; }
.figures { display: grid; grid-template-columns: repeat(4, 1fr) 1.4fr; align-items: center; padding: 16px 4px; }
.figures button, .due { display: flex; align-items: center; justify-content: center; gap: 14px; background: none; color: var(--ink); border: 0; border-right: 1px solid var(--line); padding: 0 8px; }
.figures button:hover { color: var(--green); text-decoration: underline; }
.figures .urgent b { color: #b63a29; }
.figures small { font-size: 13px; color: var(--muted); }
.figures b { font-size: 23px; font-variant-numeric: tabular-nums; }
.due { border: none; color: var(--green); }
.due strong { display: block; font-size: 15px; }
.main-pane { min-width: 0; }
.switcher { display: flex; align-items: center; gap: 4px; margin-bottom: 12px; }
.switcher button { border: 0; border-radius: 7px; color: var(--muted); background: none; padding: 7px 15px; font-size: 14px; }
.switcher button[aria-pressed=true] { background: #e1efea; font-weight: 600; color: var(--green); }
.switcher button:hover { color: var(--green); }
.desk { display: grid; grid-template-columns: minmax(0, 1.42fr) minmax(340px, 1fr); align-items: start; gap: 18px; }
aside { display: grid; gap: 18px; min-width: 0; grid-template-columns: minmax(0, 1fr); }
@media (max-width: 870px) {
  .desk { grid-template-columns: minmax(0, 1fr); }
  .figures button { flex-direction: column; gap: 0; }
}
@media (max-width: 620px) {
  .title { flex-direction: column; padding: 18px; gap: 12px; }
  h1 { font-size: 22px; }
  details { padding: 10px 18px; }
  .figures { grid-template-columns: repeat(4, 1fr); padding: 14px 4px 10px; }
  .figures button { padding: 0 2px; }
  .figures button:nth-child(4) { border: 0; }
  .figures small { font-size: 12px; }
  .due { grid-column: 1/-1; margin-top: 10px; gap: 8px; }
  .due strong { display: inline; margin-left: 10px; font-size: 14px; }
}
</style>
