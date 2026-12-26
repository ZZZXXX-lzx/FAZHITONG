<template>
  <el-dialog v-model="visible" title="生成结果" width="720px" top="6vh" :close-on-click-modal="false"
    :close-on-press-escape="!saving" :show-close="!saving">
    <p class="fzt-sub">{{ source }} · 使用前请核对当事人信息、日期和条款。</p>
    <el-form label-position="top" @submit.prevent="save">
      <el-form-item label="文书名称">
        <el-input v-model="name" maxlength="255" :disabled="saving" />
      </el-form-item>
      <el-form-item label="正文">
        <el-input type="textarea" v-model="content" :rows="13" aria-label="编辑起草结果" :disabled="saving" />
      </el-form-item>
    </el-form>
    <template #footer>
      <el-button @click="copy">复制文本</el-button>
      <el-button @click="downloadWord(name, content)">下载 Word</el-button>
      <el-button type="primary" :loading="saving" @click="save">保存到我的文书</el-button>
      <el-button @click="visible = false" :disabled="saving">关闭</el-button>
    </template>
  </el-dialog>
</template>

<script setup>
import { ref } from 'vue'
import { ElMessage } from 'element-plus'
import { documentApi } from '@/api'
import { canSave, downloadWord } from './documents'

const emit = defineEmits(['saved'])
const visible = ref(false)
const name = ref('')
const content = ref('')
const source = ref('')
const saving = ref(false)

function open(title, text, origin) {
  name.value = title
  content.value = text
  source.value = origin
  visible.value = true
}
defineExpose({ open })

async function copy() {
  try {
    await navigator.clipboard.writeText(content.value)
    ElMessage.success('已复制到剪贴板')
  } catch { ElMessage.warning('复制失败，请手动选择文本复制') }
}

async function save() {
  if (saving.value) return
  if (!name.value.trim()) return ElMessage.warning('请填写文书名称')
  if (!canSave(content.value)) return
  saving.value = true
  try {
    await documentApi.saveDraft({ docName: name.value.trim(), content: content.value })
    ElMessage.success('已保存到我的文书')
    visible.value = false
    emit('saved')
  } catch { /* 请求错误由统一拦截器提示。 */ }
  finally { saving.value = false }
}
</script>

<style scoped>
.fzt-sub { margin-bottom: 14px; }
</style>
