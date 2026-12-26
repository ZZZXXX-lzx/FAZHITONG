<template>
  <div>
    <h2 style="margin-bottom: 20px">法律援助审核</h2>

    <el-card>
      <div style="margin-bottom: 16px; display: flex; gap: 12px; align-items: center">
        <el-select v-model="filterStatus" :value-on-clear="null" placeholder="筛选状态" clearable style="width: 160px" @change="search">
          <el-option label="待审核" :value="0" />
          <el-option label="已通过" :value="1" />
          <el-option label="已驳回" :value="-1" />
        </el-select>
      </div>

      <el-alert v-if="failed" type="error" :closable="false">加载失败 <el-button link @click="search">重试</el-button></el-alert>
      <el-table :data="list" stripe v-loading="loading">
        <el-table-column prop="applicantName" label="申请人" width="120" />
        <el-table-column prop="phone" label="电话" width="140" />
        <el-table-column label="案件类型" width="120">
          <template #default="{ row }">{{ caseTypeLabel(row.caseType) }}</template>
        </el-table-column>
        <el-table-column prop="caseDesc" label="案情描述" min-width="200" show-overflow-tooltip />
        <el-table-column label="状态" width="100">
          <template #default="{ row }">
            <el-tag :type="statusColor(row.status)" size="small">
              {{ statusLabel(row.status) }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column label="时间" width="180">
          <template #default="{ row }">{{ formatTime(row.createTime) }}</template>
        </el-table-column>
        <el-table-column label="操作" width="100" fixed="right">
          <template #default="{ row }">
            <el-button link type="primary" @click="openAuditDialog(row)">{{ row.status === 0 ? '审核' : '详情' }}</el-button>
          </template>
        </el-table-column>
      </el-table>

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

    <el-dialog v-model="auditDialogVisible" title="法律援助审核" width="600px">
      <template v-if="currentItem">
        <div style="margin-bottom: 16px">
          <p><strong>申请人：</strong>{{ currentItem.applicantName }}</p>
          <p v-if="currentItem.idCard"><strong>证件尾号</strong> {{ currentItem.idCard.slice(-4) }}</p>
          <p><strong>联系电话：</strong>{{ currentItem.phone }}</p>
          <p><strong>联系地址：</strong>{{ currentItem.address }}</p>
          <p><strong>案件类型：</strong>{{ caseTypeLabel(currentItem.caseType) }}</p>
          <p><strong>经济状况：</strong>{{ economicLabel(currentItem.incomeStatus) }}</p>
          <p><strong>案情描述：</strong></p>
          <div style="background: #f5f7fa; padding: 12px; border-radius: 6px; white-space: pre-wrap">{{ currentItem.caseDesc }}</div>
        </div>
        <el-divider />
        <el-form label-position="top" :disabled="currentItem.status !== 0">
          <el-form-item label="审核结果">
            <el-radio-group v-model="auditForm.status">
              <el-radio :value="1">通过</el-radio>
              <el-radio :value="-1">驳回</el-radio>
            </el-radio-group>
          </el-form-item>
          <el-form-item label="审核意见" required>
            <el-input
              v-model.trim="auditForm.remark" maxlength="512"
              type="textarea"
              :rows="3"
              placeholder="请输入审核备注"
            />
          </el-form-item>
          <el-form-item v-if="auditForm.status === 1" label="指派律师账号 ID（选填）">
            <el-input
              v-model.trim="auditForm.assignedLawyerId"
              placeholder="请输入已通过审核的律师账号 ID"
            />
          </el-form-item>
        </el-form>
      </template>
      <template #footer>
        <el-button @click="auditDialogVisible = false">取消</el-button>
        <el-button v-if="currentItem?.status === 0" type="primary" :loading="submitting" @click="handleAudit">确认审核</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
import { ref, reactive } from 'vue'
import { ElMessage } from 'element-plus'
import { useRoute } from 'vue-router'
import { usePagedList } from '@/utils/usePagedList'
import { legalAidApi } from '@/api'

const route = useRoute()
const filterStatus = ref(['0','1','-1'].includes(route.query.status) ? Number(route.query.status) : null)
const { rows: list, page, size, total, loading, search, load: onPageChange, failed } = usePagedList(
  legalAidApi.list, () => ({ status: filterStatus.value ?? undefined }),
)

const auditDialogVisible = ref(false)
const submitting = ref(false)
const currentItem = ref(null)

const auditForm = reactive({
  status: 1,
  remark: '',
  assignedLawyerId: '',
})

const statusMap = {
  0: { label: '待审核', color: 'warning' },
  1: { label: '已通过', color: 'success' },
  '-1': { label: '已驳回', color: 'danger' },
}

function statusLabel(status) {
  return statusMap[status]?.label || '状态待核实'
}

function statusColor(status) {
  return statusMap[status]?.color || 'info'
}

const caseTypeMap = {
  CIVIL: '民事案件',
  CRIMINAL: '刑事案件',
  ADMINISTRATIVE: '行政案件',
  LABOR: '劳动争议',
  FAMILY: '婚姻家庭',
  OTHER: '其他',
}

function caseTypeLabel(type) {
  return caseTypeMap[type] || type || ''
}

const economicMap = {
  LOW_INCOME: '低保户',
  HARDSHIP: '困难家庭',
  DISABILITY: '残疾',
  OTHER: '其他困难',
}

function economicLabel(status) {
  return economicMap[status] || status || ''
}

let detailRequest = 0
async function openAuditDialog(row) {
  const request = ++detailRequest
  try {
    const data = await legalAidApi.getById(row.id)
    if (request !== detailRequest) return
    currentItem.value = data
    auditForm.status = data.status || 1
    auditForm.remark = data.reviewRemark || ''
    auditForm.assignedLawyerId = String(data.assignedLawyerId || '')
    auditDialogVisible.value = true
  } catch { /* The action remains available for retry. */ }
}

async function handleAudit() {
  if (!currentItem.value || currentItem.value.status !== 0 || submitting.value) return
  if (!auditForm.remark) return ElMessage.warning('请填写审核意见')
  const assignment = auditForm.status === 1 ? auditForm.assignedLawyerId : ''
  if (assignment && (!/^[1-9][0-9]*$/.test(assignment) || !Number.isSafeInteger(Number(assignment)))) {
    return ElMessage.warning('请输入有效的律师账号 ID')
  }
  submitting.value = true
  try {
    await legalAidApi.audit(currentItem.value.id, auditForm.status, auditForm.remark, assignment ? Number(assignment) : undefined)
    ElMessage.success('审核结果已保存')
    auditDialogVisible.value = false
    await onPageChange()
  } catch (error) {
    if (error.response?.status === 409) { auditDialogVisible.value = false; await onPageChange() }
  } finally { submitting.value = false }
}

function formatTime(time) {
  if (!time) return ''
  if (typeof time === 'string') return time.replace('T', ' ').substring(0, 19)
  return String(time)
}

</script>

<style scoped>
</style>
