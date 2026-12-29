<template>
  <el-card class="tasks" shadow="never">
    <template #header>
      <div class="heading">
        <strong>{{ caseId ? '本案待办' : '我的待办' }}</strong>
        <div class="fzt-actions">
          <slot name="checklist" />
          <el-button type="primary" size="small" :disabled="busy" @click="openEditor()">新增待办</el-button>
        </div>
      </div>
    </template>
    <div class="heading">
      <el-radio-group v-model="done" size="small" @change="load(1)">
        <el-radio-button :value="false">待处理</el-radio-button>
        <el-radio-button :value="true">已完成</el-radio-button>
      </el-radio-group>
      <span v-if="!error && !loading" class="count">共 {{ total }} 项</span>
    </div>
    <div v-loading="loading" class="items">
      <el-button v-if="error" link type="primary" @click="load(page)">待办加载失败，点击重试</el-button>
      <el-empty v-else-if="!loading && !rows.length" :description="done ? '暂无已完成事项' : '暂无待处理事项'" :image-size="52" />
      <div v-for="task in rows" :key="task.id" class="task">
        <div class="info">
          <strong>{{ task.title }}</strong>
          <div class="meta">
            <span v-if="caseId">#{{ task.id }}</span>
            <span v-if="task.done">{{ task.completedAt?.slice(0, 10) }} 完成</span>
            <span v-else-if="task.dueDate" :class="{ late: task.dueDate < today, today: task.dueDate === today }">
              {{ task.dueDate < today ? '已逾期 · ' : task.dueDate === today ? '今天到期 · ' : '到期日 ' }}{{ task.dueDate }}
            </span>
            <span v-else>未设到期日</span>
            <router-link v-if="!caseId && task.caseId && task.caseName" :to="{ path: '/lawyer/cases', query: { caseId: String(task.caseId) } }">
              {{ task.caseName }} · #{{ task.caseId }}
            </router-link>
          </div>
        </div>
        <div class="actions">
          <el-button link type="primary" :disabled="busy" @click="change(task, 'toggle')">{{ task.done ? '恢复' : '完成' }}</el-button>
          <el-button v-if="!task.done" link type="primary" :disabled="busy" @click="handover = task">团队分派</el-button>
          <el-button link :disabled="busy" @click="openEditor(task)">编辑</el-button>
          <el-button link type="danger" :disabled="busy" @click="change(task, 'delete')">删除</el-button>
        </div>
      </div>
    </div>
    <el-pagination v-if="total > size" small layout="prev, pager, next" :pager-count="5" :page-size="size"
      :total="total" :current-page="page" @current-change="load" />
    <el-dialog v-model="visible" :title="editing ? '编辑待办' : '新增待办'" width="min(480px, 94vw)"
      :close-on-click-modal="false" :show-close="!busy" :close-on-press-escape="!busy" @close="cancelLookup">
      <el-form :model="form" :disabled="busy" label-position="top" @submit.prevent="save">
        <el-form-item label="待办事项">
          <el-input v-model="form.title" maxlength="200" placeholder="例如，整理开庭材料" show-word-limit />
        </el-form-item>
        <el-form-item v-if="!caseId" label="关联案件">
          <el-select v-model="form.caseId" clearable filterable remote :loading="searching" :remote-method="findCases"
            @visible-change="open => open && findCases('')" placeholder="选填，可按案件名称、当事人或案由检索">
            <el-option v-for="item in options" :key="item.id" :value="item.id" :label="item.caseName + ' · #' + item.id" />
          </el-select>
        </el-form-item>
        <el-form-item label="到期日">
          <el-date-picker v-model="form.dueDate" type="date" value-format="YYYY-MM-DD" placeholder="选填" />
        </el-form-item>
        <el-alert v-if="conflict" title="待办已更新，请保留需要的输入，关闭后重新编辑。" type="warning" :closable="false" />
      </el-form>
      <template #footer>
        <el-button :disabled="busy" @click="visible = false">取消</el-button>
        <el-button type="primary" :disabled="!form.title.trim() || conflict" :loading="busy" @click="save">保存</el-button>
      </template>
    </el-dialog>
    <TaskHandover v-if="handover" :task="handover" @close="handover = null" />
  </el-card>
</template>

<script setup>
import { defineAsyncComponent, onBeforeUnmount, onMounted, reactive, ref } from 'vue'
import { ElMessageBox } from 'element-plus'
import { useBusinessDay } from '@/composables/useBusinessDay'
import { consultationApi } from '@/api'

const TaskHandover = defineAsyncComponent(() => import('./TaskHandover.vue'))
const handover = ref(null)
const props = defineProps({ caseId: Number })
const emit = defineEmits(['changed'])
const size = 5
const rows = ref([]), total = ref(0), page = ref(1), done = ref(false)
const busy = ref(false), loading = ref(false), error = ref(false)
const visible = ref(false), editing = ref(null), conflict = ref(false)
const options = ref([]), searching = ref(false)
const form = reactive({ title: '', dueDate: null, caseId: null })
let active = true, version = 0, lookup = 0
const today = useBusinessDay()

async function load(nextPage = page.value) {
  const request = ++version
  page.value = nextPage
  loading.value = true
  error.value = false
  rows.value = []
  try {
    const result = await consultationApi.tasks({ done: done.value, page: nextPage, size, caseId: props.caseId })
    if (!active || request !== version) return
    const last = Math.max(1, Math.ceil(result.total / size))
    if (nextPage > last) return load(last)
    total.value = result.total
    rows.value = result.list
  } catch {
    if (active && request === version) { error.value = true; total.value = 0 }
  } finally {
    if (request === version) loading.value = false
  }
}

async function findCases(value) {
  if (!visible.value) return
  const request = ++lookup
  searching.value = true
  try {
    const result = await consultationApi.caseList({ page: 1, size: 20, keyword: value.trim() || undefined })
    if (!active || request !== lookup) return
    const selected = options.value.find(item => item.id === form.caseId)
    options.value = selected && !result.list.some(item => item.id === selected.id)
      ? [selected, ...result.list] : result.list
  } catch {
    if (request === lookup) options.value = options.value.filter(item => item.id === form.caseId)
  } finally {
    if (request === lookup) searching.value = false
  }
}

function cancelLookup() { lookup++ }

function openEditor(task) {
  if (busy.value) return
  lookup++
  searching.value = conflict.value = false
  editing.value = task || null
  options.value = task?.caseId ? [{ id: task.caseId, caseName: task.caseName }] : []
  Object.assign(form, { title: task?.title || '', dueDate: task?.dueDate ?? null, caseId: task?.caseId ?? null })
  visible.value = true
}

async function save() {
  if (!active || busy.value || !form.title.trim() || conflict.value) return
  const payload = { title: form.title.trim(), dueDate: form.dueDate || null, caseId: props.caseId || form.caseId || null }
  busy.value = true
  try {
    if (editing.value) await consultationApi.editTask(editing.value, payload)
    else await consultationApi.createTask(payload)
    if (!active) return
    visible.value = false
    emit('changed')
    if (!editing.value) done.value = false
    await load(editing.value ? page.value : 1)
  } catch (e) {
    if (active && e.response?.status === 409) { conflict.value = true; emit('changed'); await load() }
  } finally { busy.value = false }
}

async function change(task, action) {
  if (!active || busy.value) return
  busy.value = true
  try {
    if (action === 'delete') {
      await ElMessageBox.confirm(`确定删除待办「${task.title}」？`, '删除待办', { confirmButtonText: '删除', cancelButtonText: '取消' })
      if (!active) return
      await consultationApi.deleteTask(task)
    } else await consultationApi.setTaskDone(task, !task.done)
    if (active) { emit('changed'); await load() }
  } catch (e) {
    if (active && e?.response?.status === 409) { emit('changed'); await load() }
  } finally { busy.value = false }
}

onMounted(() => load())
onBeforeUnmount(() => { active = false; lookup++; version++ })
defineExpose({ load, pending() { done.value = false; load(1) } })
</script>

<style scoped>
.heading, .task, .actions, .meta { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
.heading, .task { justify-content: space-between; }
.items { min-height: 105px; }
.task { padding: 15px 0; border-bottom: 1px solid var(--el-border-color-lighter); }
.info { min-width: 0; flex: 1 1 210px; overflow-wrap: anywhere; font-size: 14px; }
.meta, .count { color: var(--muted); font-size: 13px; }
.meta { margin-top: 6px; }
.meta a { color: var(--green); text-decoration: none; }
.meta a:hover { text-decoration: underline; }
.late { color: #b42318; }
.today { color: #99520b; }
.actions .el-button { margin: 0; }
.el-pagination { margin-top: 12px; }
@media(max-width: 620px) {
  .heading .el-button { min-height: 32px; }
  .task { align-items: start; gap: 4px; padding: 12px 0 6px; }
  .info { flex: 1 1 100%; }
  .actions { gap: 6px; margin-left: auto; }
  .actions .el-button { min-height: 38px; padding-inline: 10px; }
  .meta { gap: 3px 10px; }
}
</style>
