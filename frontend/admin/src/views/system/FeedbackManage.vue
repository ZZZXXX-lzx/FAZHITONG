<template>
  <div>
    <h2 style="margin-bottom: 20px">反馈管理</h2>

    <el-card>
      <div style="margin-bottom: 16px; display: flex; gap: 12px; align-items: center">
        <el-select v-model="filterType" placeholder="筛选类型" clearable style="width: 160px" @change="search">
          <el-option label="Bug反馈" value="BUG" />
          <el-option label="功能建议" value="SUGGESTION" />
          <el-option label="投诉" value="COMPLAINT" />
          <el-option label="其他" value="OTHER" />
        </el-select>
        <el-select v-model="filterStatus" :value-on-clear="null" placeholder="筛选状态" clearable style="width: 160px" @change="search">
          <el-option label="待处理" :value="0" />
          <el-option label="已回复" :value="1" />
        </el-select>
      </div>

      <el-alert v-if="failed" type="error" :closable="false">加载失败 <el-button link @click="search">重试</el-button></el-alert>
      <ResponsiveTable :data="list" stripe :loading="loading" label="意见反馈" :columns="recordColumns">
        <template #type="{ row }">
          <el-tag :type="typeColor(row.type)" size="small">{{ typeLabel(row.type) }}</el-tag>
        </template>
        <template #status="{ row }">
          <el-tag :type="row.status === 1 ? 'success' : 'info'" size="small">
            {{ row.status === 1 ? '已回复' : '待处理' }}
          </el-tag>
        </template>
        <template #createdAt="{ row }">{{ formatTime(row.createTime) }}</template>
        <template #actions="{ row }">
          <el-button link type="primary" @click="openReplyDialog(row)">回复</el-button>
        </template>
      </ResponsiveTable>

      <el-pagination
        v-if="total > 0"
        background
        layout="prev, pager, next"
        :total="total"
        :page-size="size"
        :current-page="page"
        @current-change="onPageChange"
        style="margin-top: 16px; text-align: center"
      />
    </el-card>

    <el-dialog v-model="replyDialogVisible" title="回复反馈" width="600px" :close-on-click-modal="false"
      :close-on-press-escape="!submitting" :show-close="!submitting">
      <template v-if="currentFeedback">
        <div style="margin-bottom: 16px">
          <p><strong>标题：</strong>{{ currentFeedback.title }}</p>
          <p><strong>类型：</strong>{{ typeLabel(currentFeedback.type) }}</p>
          <p><strong>内容：</strong></p>
          <div class="original" tabindex="0" aria-label="原反馈内容">{{ currentFeedback.content }}</div>
        </div>
        <el-divider />
        <el-input
          v-model="replyContent"
          type="textarea"
          :rows="4"
          aria-label="回复内容"
          :disabled="submitting"
          maxlength="15000"
          show-word-limit
          placeholder="请输入回复内容"
        />
      </template>
      <template #footer>
        <el-button :disabled="submitting" @click="replyDialogVisible = false">取消</el-button>
        <el-button type="primary" :loading="submitting" @click="handleReply">确认回复</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
import ResponsiveTable from '../../../../shared/ResponsiveTable.vue'
import { ref } from 'vue'
import { ElMessage } from 'element-plus'
import { useRoute } from 'vue-router'
import { usePagedList } from '@/utils/usePagedList'
import { feedbackApi } from '@/api'

const recordColumns = [
  { prop: 'type', label: '类型', width: 100 },
  { prop: 'title', label: '标题', minWidth: 160 },
  { prop: 'content', label: '内容', minWidth: 200, showOverflowTooltip: true },
  { prop: 'contact', label: '联系方式', width: 140 },
  { prop: 'status', label: '状态', width: 80 },
  { prop: 'reply', label: '回复', minWidth: 160, showOverflowTooltip: true },
  { prop: 'createdAt', label: '时间', width: 180 },
  { prop: 'actions', label: '操作', width: 100, fixed: 'right' },
]

const route = useRoute()
const filterType = ref('')
const filterStatus = ref(['0','1'].includes(route.query.status) ? Number(route.query.status) : null)
const { rows: list, total, page, size, loading, failed, load: onPageChange, search } = usePagedList(
  feedbackApi.list, () => ({ type: filterType.value || undefined, status: filterStatus.value ?? undefined }),
)

const replyDialogVisible = ref(false)
const submitting = ref(false)
const currentFeedback = ref(null)
const replyContent = ref('')

const typeMap = {
  BUG: { label: 'Bug', color: 'danger' },
  SUGGESTION: { label: '建议', color: 'success' },
  COMPLAINT: { label: '投诉', color: 'warning' },
  OTHER: { label: '其他', color: 'info' },
}

function typeLabel(type) {
  return typeMap[type]?.label || '其他'
}

function typeColor(type) {
  return typeMap[type]?.color || 'info'
}

function openReplyDialog(row) {
  currentFeedback.value = row
  replyContent.value = row.reply || ''
  replyDialogVisible.value = true
}

async function handleReply() {
  if (submitting.value || !currentFeedback.value) return
  const reply = replyContent.value.trim()
  if (!reply) {
    ElMessage.warning('请输入回复内容')
    return
  }
  submitting.value = true
  try {
    await feedbackApi.reply(currentFeedback.value.id, reply)
    ElMessage.success('回复成功')
    replyDialogVisible.value = false
    await onPageChange()
  } catch {
    // Keep the reply open for retry. The request interceptor displays the error.
  } finally {
    submitting.value = false
  }
}

function formatTime(time) {
  if (!time) return ''
  if (typeof time === 'string') return time.replace('T', ' ').substring(0, 19)
  return String(time)
}

</script>

<style scoped>
.original {
  max-height: min(28vh, 240px);
  overflow: auto;
  overflow-wrap: anywhere;
  white-space: pre-wrap;
  padding: 12px;
  border-radius: 6px;
  background: #f5f7fa;
}
</style>
