<template>
  <div class="document-list">
    <div class="fzt-heading">
      <div><h1>文书中心</h1><p>按模板填写或描述起草需求，在「我的文书」查看和下载已保存的文档。</p></div>
      <el-button type="primary" :icon="EditPen" @click="openDraft">智能起草</el-button>
    </div>
    <div class="tabs">
      <button :aria-pressed="!showRecords" @click="switchMode(false)">模板库</button>
      <button :aria-pressed="showRecords" @click="switchMode(true)">我的文书</button>
    </div>

    <TemplateList v-if="!showRecords" embedded />
    <template v-else-if="userStore.isLoggedIn">
      <div class="toolbar">
        <span v-if="!recordsFailed" class="fzt-sub">共 {{ records.length }} 份文书</span>
        <el-button text type="primary" :disabled="recordsLoading" @click="loadRecords">刷新</el-button>
      </div>
      <div v-loading="recordsLoading" class="record-list">
        <el-empty v-if="recordsFailed" description="文书记录加载失败">
          <el-button @click="loadRecords">重试</el-button>
        </el-empty>
        <el-empty v-else-if="!recordsLoading && !records.length" description="还没有保存文书">
          <el-button type="primary" plain @click="switchMode(false)">浏览模板库</el-button>
        </el-empty>
        <article v-for="record in records" :key="record.id" class="record-card fzt-panel">
          <div class="record-main">
            <h2>{{ record.docName || '法律文书' }}</h2>
            <div class="fzt-sub">
              <el-tag size="small" effect="plain" :type="record.templateId ? 'success' : 'info'">{{ record.templateId ? '模板生成' : '文书起草' }}</el-tag>
              {{ formatTime(record.createTime) }}
            </div>
          </div>
          <div class="fzt-actions">
            <el-button size="small" @click="previewItem = record; showPreview = true">预览</el-button>
            <el-button size="small" type="primary" plain @click="downloadWord(record.docName, record.data)">下载 Word</el-button>
            <el-button size="small" type="danger" plain @click="removeRecord(record)">删除</el-button>
          </div>
        </article>
      </div>
    </template>

    <el-dialog v-model="showDraft" title="智能起草" width="690px" :close-on-click-modal="false"
      :close-on-press-escape="!draftLoading" :show-close="!draftLoading">
      <p class="hint fzt-sub">请先隐去真实姓名、证件号码和联系方式。启用 AI 时，需求会发送给模型服务。模型不可用时，将使用模板或规则起草。</p>
      <el-form label-position="top" @submit.prevent="submitDraft">
        <el-form-item label="文书类型">
          <el-input v-model="draftType" placeholder="如劳动合同、借款协议、民事起诉状" maxlength="128" :disabled="draftLoading" />
        </el-form-item>
        <el-form-item label="需求描述" required>
          <el-input type="textarea" v-model="draftDesc" :rows="8" maxlength="10000" show-word-limit :disabled="draftLoading"
            placeholder="请描述双方的权利义务、关键日期、费用与验收标准等。" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="showDraft = false" :disabled="draftLoading">取消</el-button>
        <el-button type="primary" :loading="draftLoading" :disabled="!draftDesc.trim()" @click="submitDraft">生成文书</el-button>
      </template>
    </el-dialog>

    <DraftEditor ref="editor" @saved="onSaved" />
    <el-dialog v-model="showPreview" :title="previewItem?.docName || '文书预览'" width="720px">
      <div class="paper">{{ previewItem?.data || '当前记录缺少正文' }}</div>
      <template #footer>
        <el-button @click="showPreview = false">关闭</el-button>
        <el-button type="primary" @click="downloadWord(previewItem.docName, previewItem.data)">下载 Word</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
import { ref, computed, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import { EditPen } from '@element-plus/icons-vue'
import { documentApi } from '@/api'
import { useUserStore } from '@/store/user'
import TemplateList from '../templates/TemplateList.vue'
import DraftEditor from './DraftEditor.vue'
import { downloadWord } from './documents'

const route = useRoute()
const router = useRouter()
const userStore = useUserStore()
const showRecords = computed(() => route.query.mode === 'records')
const editor = ref(null)
const showDraft = ref(false)
const draftType = ref('')
const draftDesc = ref('')
const draftLoading = ref(false)
const records = ref([])
const recordsLoading = ref(false)
const recordsFailed = ref(false)
const showPreview = ref(false)
const previewItem = ref(null)
let request = 0

function switchMode(records) {
  if (records === showRecords.value) return
  router.replace({ path: '/documents', query: { ...route.query, mode: records ? 'records' : undefined } })
}

function login(redirect) {
  router.replace({ path: '/login', query: { redirect } })
}

watch(() => route.query.mode, mode => {
  if (route.name !== 'Documents') return
  if (!userStore.isLoggedIn && (mode === 'records' || mode === 'draft')) {
    login(route.fullPath)
  } else if (mode === 'records') {
    loadRecords()
  } else if (mode === 'draft') {
    showDraft.value = true
    router.replace({ path: '/documents', query: { ...route.query, mode: undefined } })
  }
}, { immediate: true })

async function loadRecords() {
  const sequence = ++request
  recordsLoading.value = true
  recordsFailed.value = false
  try {
    const result = await documentApi.records()
    if (sequence === request) records.value = result
  } catch {
    if (sequence === request) { records.value = []; recordsFailed.value = true }
  } finally {
    if (sequence === request) recordsLoading.value = false
  }
}

function formatTime(value) {
  if (!value) return ''
  const date = new Date(value)
  return isNaN(date.getTime()) ? value : date.toLocaleString('zh-CN', { hour12: false })
}

function openDraft() {
  if (!userStore.isLoggedIn) {
    login(router.resolve({ path: '/documents', query: { ...route.query, mode: 'draft' } }).fullPath)
    return
  }
  showDraft.value = true
}

async function submitDraft() {
  if (!draftDesc.value.trim() || draftLoading.value) return
  draftLoading.value = true
  try {
    const title = draftType.value.trim() || '法律文书'
    const draft = await documentApi.aiDraft(title, draftDesc.value.trim())
    const source = ({ AI: 'AI 起草', TEMPLATE: '模板起草', RULE: '规则起草' })[draft.source] || '辅助起草'
    showDraft.value = false
    editor.value?.open(title, draft.content, source)
  } catch { /* 请求错误由统一拦截器提示。 */ }
  finally { draftLoading.value = false }
}

function onSaved() {
  draftType.value = ''
  draftDesc.value = ''
  if (showRecords.value) loadRecords()
  else switchMode(true)
}

async function removeRecord(record) {
  try {
    await ElMessageBox.confirm(`确定删除文书「${record.docName || '该记录'}」吗？删除后不可恢复。`, '删除确认', {
      type: 'warning', confirmButtonText: '确认删除', cancelButtonText: '取消',
    })
    await documentApi.deleteRecord(record.id)
    ElMessage.success('已删除')
    loadRecords()
  } catch { /* 用户取消或请求错误。 */ }
}
</script>

<style scoped>
.document-list { width: min(1200px, calc(100% - 36px)); margin: 32px auto; }
.tabs { display: flex; gap: 26px; border-bottom: 1px solid var(--line); margin: 20px 0; }
.tabs button { border: 0; padding: 7px 2px 11px; border-bottom: 3px solid transparent; background: none; color: var(--muted); }
.tabs button[aria-pressed="true"] { color: var(--green); font-weight: 600; border-color: var(--green); }
.toolbar { display: flex; align-items: center; justify-content: space-between; margin-bottom: 12px; }
.record-list { display: grid; gap: 12px; min-height: 160px; align-content: start; }
.record-card { display: flex; justify-content: space-between; align-items: center; gap: 14px; padding: 16px 20px; flex-wrap: wrap; }
.record-main { min-width: 0; overflow-wrap: anywhere; }
.record-card h2 { font-size: 16px; margin-bottom: 5px; }
.el-tag { margin-right: 7px; }
.hint { margin-bottom: 15px; }
.paper { white-space: pre-wrap; background: var(--paper); border-radius: 8px; padding: 16px; line-height: 1.8; max-height: 55vh; overflow: auto; }
@media(max-width: 640px) {
  .document-list { margin-top: 20px; }
  .record-card { padding: 14px; }
  .fzt-actions { gap: 7px; }
}
</style>
