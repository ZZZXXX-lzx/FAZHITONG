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
    <DocumentRecords v-else-if="userStore.isLoggedIn" ref="recordsPanel" :key="userStore.token"
      @templates="switchMode(false)" />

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
  </div>
</template>

<script setup>
import { ref, computed, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { EditPen } from '@element-plus/icons-vue'
import { documentApi } from '@/api'
import { useUserStore } from '@/store/user'
import TemplateList from '../templates/TemplateList.vue'
import DraftEditor from './DraftEditor.vue'
import DocumentRecords from './DocumentRecords.vue'

const route = useRoute()
const router = useRouter()
const userStore = useUserStore()
const showRecords = computed(() => route.query.mode === 'records')
const editor = ref(null)
const showDraft = ref(false)
const draftType = ref('')
const draftDesc = ref('')
const draftLoading = ref(false)
const recordsPanel = ref(null)

function switchMode(records) {
  if (records === showRecords.value) return
  router.replace({ path: '/documents', query: { ...route.query, mode: records ? 'records' : undefined, recordId: undefined } })
}

function login(redirect) {
  router.replace({ path: '/login', query: { redirect } })
}

watch(() => route.query.mode, mode => {
  if (route.name !== 'Documents') return
  if (!userStore.isLoggedIn && (mode === 'records' || mode === 'draft')) {
    login(route.fullPath)
  } else if (mode === 'draft') {
    showDraft.value = true
    router.replace({ path: '/documents', query: { ...route.query, mode: undefined } })
  }
}, { immediate: true })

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
  if (showRecords.value) recordsPanel.value?.load(1)
  else switchMode(true)
}
</script>

<style scoped>
.document-list { width: min(1200px, calc(100% - 36px)); margin: 32px auto; }
.tabs { display: flex; gap: 26px; border-bottom: 1px solid var(--line); margin: 20px 0; }
.tabs button { border: 0; padding: 7px 2px 11px; border-bottom: 3px solid transparent; background: none; color: var(--muted); }
.tabs button[aria-pressed="true"] { color: var(--green); font-weight: 600; border-color: var(--green); }
.hint { margin-bottom: 15px; }
@media(max-width: 640px) {
  .document-list { margin-top: 20px; }
}
</style>
