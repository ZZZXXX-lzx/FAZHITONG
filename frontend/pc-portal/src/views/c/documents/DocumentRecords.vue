<template>
  <div class="toolbar">
    <span v-if="!error" class="fzt-sub">共 {{ total }} 份文书</span>
    <el-button text type="primary" :disabled="loading" @click="load()">刷新</el-button>
  </div>
  <div v-loading="loading" class="record-list">
    <el-empty v-if="error" description="文书记录加载失败">
      <el-button @click="load()">重试</el-button>
    </el-empty>
    <el-empty v-else-if="!loading && !records.length" description="还没有保存文书">
      <el-button type="primary" plain @click="$emit('templates')">浏览模板库</el-button>
    </el-empty>
    <article v-for="record in records" :key="record.id" class="record-card fzt-panel">
      <div class="record-main">
        <h2>{{ record.docName || '法律文书' }}</h2>
        <div class="fzt-sub">
          <el-tag size="small" effect="plain" :type="record.templateId ? 'success' : 'info'">{{ record.templateId ? '模板生成' : '文书起草' }}</el-tag>
          {{ recordTime(record.createTime) }}
        </div>
      </div>
      <div class="fzt-actions">
        <el-button size="small" @click="setPreview(record.id)">预览</el-button>
        <el-button size="small" type="primary" plain :loading="downloading === record.id"
          :disabled="!!downloading" @click="download(record)">下载 Word</el-button>
        <el-button size="small" type="danger" plain :disabled="!!deleting" @click="remove(record)">删除</el-button>
      </div>
    </article>
  </div>
  <el-pagination v-if="total > size" background layout="prev, pager, next" :pager-count="5"
    :total="total" :page-size="size" :current-page="page" @current-change="load" />

  <el-dialog :model-value="!!recordId" :title="preview?.docName || '文书预览'" width="720px"
    @update:model-value="visible => !visible && setPreview()">
    <p v-if="opening" role="status">正在读取文书…</p>
    <el-empty v-else-if="!preview" description="无法读取文书，请检查记录是否仍然存在">
      <el-button @click="open(recordId)">重试</el-button>
    </el-empty>
    <div v-else class="paper">{{ preview.data || '当前记录缺少正文' }}</div>
    <template #footer>
      <el-button @click="setPreview()">关闭</el-button>
      <el-button type="primary" :disabled="!preview?.data" @click="downloadWord(preview.docName, preview.data)">下载 Word</el-button>
    </template>
  </el-dialog>
</template>

<script setup>
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import { documentApi } from '@/api'
import { recordTime, useDocumentRecords } from '@/composables/useDocumentRecords'
import { downloadWord } from './documents'

defineEmits(['templates'])
const route = useRoute()
const router = useRouter()
const { records, loading, error, total, page, size, load } = useDocumentRecords(10)
const downloading = ref(null), deleting = ref(null), preview = ref(null), opening = ref(false)
const recordId = computed(() => {
  const id = route.query.recordId
  return typeof id === 'string' && /^[1-9]\d*$/.test(id) && Number.isSafeInteger(Number(id)) ? id : ''
})
let active = true, sequence = 0

function setPreview(id) {
  router.replace({ query: { ...route.query, recordId: id ? String(id) : undefined } })
}

async function open(id) {
  const current = ++sequence
  preview.value = null
  opening.value = !!id
  if (!id) return
  try {
    const record = await documentApi.record(id)
    if (current === sequence) preview.value = record
  } catch { /* 对话框保留重试入口。 */ }
  finally { if (current === sequence) opening.value = false }
}

async function download(record) {
  if (downloading.value) return
  downloading.value = record.id
  try {
    const full = await documentApi.record(record.id)
    if (active) await downloadWord(full.docName, full.data)
  } catch { /* 请求错误由拦截器提示。 */ }
  finally { downloading.value = null }
}

async function remove(record) {
  if (deleting.value) return
  deleting.value = record.id
  try {
    await ElMessageBox.confirm('确定删除文书「' + (record.docName || '该记录') + '」吗？删除后不可恢复。', '删除确认', {
      type: 'warning', confirmButtonText: '确认删除', cancelButtonText: '取消',
    })
    if (!active) return
    await documentApi.deleteRecord(record.id)
    if (!active) return
    ElMessage.success('已删除')
    await load()
  } catch { /* 用户取消或请求错误。 */ }
  finally { deleting.value = null }
}

watch(recordId, open, { immediate: true })
onBeforeUnmount(() => { active = false; sequence++ })
defineExpose({ load })
</script>

<style scoped>
.toolbar { display: flex; align-items: center; justify-content: space-between; margin-bottom: 12px; }
.record-list { display: grid; gap: 12px; min-height: 160px; align-content: start; }
.record-card { display: flex; justify-content: space-between; align-items: center; gap: 14px; padding: 16px 20px; flex-wrap: wrap; }
.record-main { min-width: 0; overflow-wrap: anywhere; }
.record-card h2 { font-size: 16px; margin-bottom: 5px; }
.el-tag { margin-right: 7px; }
.el-pagination { margin-top: 18px; justify-content: center; flex-wrap: wrap; }
.paper { white-space: pre-wrap; background: var(--paper); border-radius: 8px; padding: 16px; line-height: 1.8; max-height: 55vh; overflow: auto; }
@media(max-width: 640px) {
  .record-card { padding: 14px; }
  .fzt-actions { gap: 7px; }
}
</style>
