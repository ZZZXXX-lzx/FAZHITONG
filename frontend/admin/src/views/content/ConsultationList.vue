<template>
  <div class="fzt-actions">
    <el-radio-group v-model="status" aria-label="回复状态" @change="search">
      <el-radio-button value="">全部</el-radio-button>
      <el-radio-button :value="0">待回复</el-radio-button>
      <el-radio-button :value="1">已回复</el-radio-button>
    </el-radio-group>
    <el-button :loading="loading" @click="load()">刷新</el-button>
  </div>
  <el-alert v-if="failed" type="error" :closable="false">咨询加载失败，请刷新后重试。</el-alert>
  <ResponsiveTable :data="rows" :loading="loading" row-key="id" empty-text="暂无符合条件的咨询" label="咨询记录" :columns="recordColumns">
    <template #type="{ row }">{{ kinds[row.consultationType] || '其他' }}</template>
    <template #submittedAt="{ row }">{{ formatTime(row.createTime) }}</template>
    <template #status="{ row }">
      <el-tag :type="row.status === 1 ? 'success' : 'warning'">{{ row.status === 1 ? '已回复' : '待回复' }}</el-tag>
    </template>
    <template #actions="{ row }">
      <el-button link type="primary" :loading="viewing === row.id" @click="open(row)">详情</el-button>
    </template>
  </ResponsiveTable>
  <el-pagination v-if="total" :current-page="page" :page-size="size" :total="total" :pager-count="5"
    layout="total, prev, pager, next" @current-change="load" />

  <el-dialog v-model="dialog" title="咨询详情" width="680px" destroy-on-close>
    <template v-if="selected">
      <h3>{{ selected.title }}</h3>
      <p class="fzt-sub">
        {{ kinds[selected.consultationType] || '其他' }} · {{ formatTime(selected.createTime) }} · {{ selected.status === 1 ? '已回复' : '待回复' }}
      </p>
      <div class="content">
        <h4>问题描述</h4>
        <p>{{ selected.question }}</p>
        <template v-if="selected.answer">
          <h4>{{ sources[selected.answerSource] || '回复内容' }}</h4>
          <p>{{ selected.answer }}</p>
          <small class="fzt-sub">{{ formatTime(selected.answerTime) }}</small>
        </template>
      </div>
    </template>
  </el-dialog>
</template>

<script setup>
import ResponsiveTable from '../../../../shared/ResponsiveTable.vue'
import { ref } from 'vue'
import { consultationApi } from '@/api'
import { usePagedList } from '@/utils/usePagedList'

const recordColumns = [
  { prop: 'title', label: '咨询标题', minWidth: 180 },
  { prop: 'type', label: '类型', minWidth: 100 },
  { prop: 'submittedAt', label: '提交时间', width: 165 },
  { prop: 'status', label: '状态', width: 95 },
  { prop: 'actions', label: '操作', width: 86 },
]

const kinds = { AI: '智能咨询', LAWYER: '律师咨询' }
const sources = { AI: 'AI 回复', RULE: '本地规则提示', LAWYER: '律师回复' }
const status = ref('')
const { rows, page, total, size, failed, loading, search, load } = usePagedList(consultationApi.list, () => ({
  status: status.value === '' ? undefined : status.value,
}))
const dialog = ref(false)
const selected = ref(null)
const viewing = ref(null)

function formatTime(time) {
  return time?.replace('T', ' ').slice(0, 16) || ''
}
async function open(row) {
  viewing.value = row.id
  try {
    const data = await consultationApi.getById(row.id)
    if (viewing.value !== row.id) return
    selected.value = data
    dialog.value = true
    if (data.status !== row.status) await load()
  } catch { /* 请求拦截器显示加载错误。 */ }
  finally { if (viewing.value === row.id) viewing.value = null }
}
</script>

<style scoped>
.fzt-actions { justify-content: space-between; margin-bottom: 18px; }
.content { max-height: 52vh; overflow-y: auto; }
.content h4 { margin-top: 18px; }
.content p { white-space: pre-wrap; line-height: 1.8; margin: 6px 0; }
@media(max-width: 480px) {
  .el-radio-group :deep(.el-radio-button__inner) { padding-inline: 10px; }
}
</style>
