<template>
  <div class="lawyer-templates">
    <router-link class="back" to="/lawyer">‹ 律师工作台</router-link>
    <div class="fzt-heading">
      <div>
        <h1>律师文书起草</h1>
        <p>按提纲填写要点，在本机整理为可编辑的文稿。仅在选择保存时上传正文。</p>
      </div>
      <div class="fzt-actions">
        <el-button @click="$router.push('/documents?mode=records')">我的文书</el-button>
        <el-button type="primary" @click="$router.push('/documents?mode=draft')">智能起草</el-button>
      </div>
    </div>
    <div class="grid">
      <button v-for="item in lawyerDocTypes" :key="item.name" class="fzt-panel" @click="start(item)">
        <el-icon :size="23"><Document /></el-icon>
        <strong>{{ item.name }}</strong>
        <span>{{ item.desc }}</span>
        <el-icon class="arrow"><ArrowRight /></el-icon>
      </button>
    </div>
    <el-dialog v-model="showForm" :title="selected?.name" width="650px" top="6vh" :close-on-click-modal="false">
      <el-form label-position="top" @submit.prevent="preview">
        <el-form-item v-for="(field, index) in selected?.fields" :key="field" :label="field">
          <el-input v-model="form[field]" type="textarea" maxlength="10000"
            :autosize="{ minRows: index < 2 ? 1 : 3, maxRows: 5 }" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="showForm = false">取消</el-button>
        <el-button type="primary" :disabled="!hasInput" @click="preview">生成并预览</el-button>
      </template>
    </el-dialog>
    <DraftEditor ref="editor" @saved="saved" />
  </div>
</template>

<script setup>
import { computed, ref } from 'vue'
import { Document, ArrowRight } from '@element-plus/icons-vue'
import DraftEditor from '@/views/c/documents/DraftEditor.vue'

const showForm = ref(false)
const editor = ref(null)
const selected = ref(null)
const form = ref({})
const hasInput = computed(() => Object.values(form.value).some(value => value.trim()))
const lawyerDocTypes = [
  { name: '起诉状', desc: '民事起诉状、刑事自诉状', fields: ['原告', '被告', '诉讼请求', '事实与理由'] },
  { name: '答辩状', desc: '民事答辩状、仲裁答辩书', fields: ['答辩人', '被答辩人', '答辩事项', '答辩理由'] },
  { name: '上诉状', desc: '民事上诉状、刑事上诉状', fields: ['上诉人', '被上诉人', '上诉请求', '上诉理由'] },
  { name: '律师函', desc: '律师函、催告函', fields: ['致送单位', '委托事项', '事实说明', '法律依据'] },
  { name: '代理词', desc: '代理词、辩护词', fields: ['案件名称', '当事人', '代理意见', '法律依据'] },
  { name: '申请书', desc: '执行申请、保全申请', fields: ['申请人', '被申请人', '申请事项', '事实理由'] },
]

function start(item) {
  if (item.name !== selected.value?.name) form.value = {}
  selected.value = item
  showForm.value = true
}

function preview() {
  if (!hasInput.value) return
  const lines = selected.value.fields.map(field => `${field}：${form.value[field]?.trim() || '________'}`)
  showForm.value = false
  editor.value.open(selected.value.name, lines.join('\n\n'), '本地提纲整理')
}

function saved() {
  form.value = {}
  selected.value = null
}
</script>

<style scoped>
.lawyer-templates { width: min(1120px, calc(100% - 36px)); margin: 28px auto; }
.back { display: inline-block; margin-bottom: 16px; font-size: 14px; }
.grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 16px; }
.grid button { display: grid; align-items: center; text-align: left; gap: 5px 14px; grid-template-columns: auto 1fr auto; color: var(--ink); }
.grid button:hover { border-color: var(--el-color-primary-light-5); }
.grid .el-icon { color: var(--gold); grid-row: 1 / 3; }
.grid .arrow { color: var(--green); grid-column: 3; }
.grid strong { font-size: 17px; }
.grid span { color: var(--muted); font-size: 13px; }
@media(max-width: 960px) { .grid { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
@media(max-width: 620px) { .grid { grid-template-columns: minmax(0, 1fr); gap: 10px; } }
</style>
