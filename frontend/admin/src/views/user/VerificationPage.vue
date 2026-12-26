<template>
  <div>
    <div class="fzt-heading">
      <div><h1>{{ kind }}资料审核</h1><p>核对申请人资料，审核结果会同步到{{ kind }}工作台。</p></div>
      <el-button @click="load()" :loading="loading">刷新</el-button>
    </div>
    <section class="fzt-panel">
      <el-radio-group v-model="filter" aria-label="审核状态" @change="applyFilter">
        <el-radio-button value="">全部</el-radio-button>
        <el-radio-button v-for="(name, value) in statuses" :key="value" :value="String(value)">{{ name }}</el-radio-button>
      </el-radio-group>
      <el-alert v-if="failed" title="资料加载失败，请刷新后重试" type="error" :closable="false" />
      <el-table :data="rows" v-loading="loading" empty-text="暂无符合条件的申请" row-key="id">
        <el-table-column prop="userId" label="账号 ID" width="90" />
        <el-table-column v-for="[key, label, width] in fields.slice(0,3)" :key="key" :prop="key" :label="label" :min-width="width" show-overflow-tooltip />
        <el-table-column label="状态" width="100">
          <template #default="{ row }"><el-tag :type="colors[row.status] || 'info'">{{ statuses[row.status] || '未知' }}</el-tag></template>
        </el-table-column>
        <el-table-column label="操作" width="112">
          <template #default="{ row }">
            <el-button type="primary" link @click="open(row)">{{ row.status === 0 ? '核对并审核' : '查看详情' }}</el-button>
          </template>
        </el-table-column>
      </el-table>
      <el-pagination v-if="total > size" :current-page="page" :page-size="size" :total="total" layout="total, prev, pager, next" :pager-count="5" @current-change="load" />
    </section>
    <el-dialog v-model="dialog" :title="kind + '资料核对'" width="610px" :close-on-click-modal="false">
      <template v-if="selected">
        <el-descriptions :column="1" border label-width="140px">
          <el-descriptions-item label="账号 ID">{{ selected.userId }}</el-descriptions-item>
          <el-descriptions-item label="账号昵称">{{ nickname || '—' }}</el-descriptions-item>
          <el-descriptions-item label="资料版本">V{{ selected.revision }} · {{ statuses[selected.status] }}</el-descriptions-item>
          <el-descriptions-item v-for="[key, label] in fields" :key="key" :label="label">{{ selected[key] ?? '—' }}</el-descriptions-item>
        </el-descriptions>
        <ProfileReviews v-if="dialog" :kind="enterprise ? 'ENTERPRISE' : 'LAWYER'"
          :profile-id="selected.id" :revision="selected.revision" :status="selected.status" />
        <template v-if="selected.status === 0">
          <label for="decision-note">审核意见 <span>驳回时必填</span></label>
          <el-input id="decision-note" v-model="remark" type="textarea" :rows="3" maxlength="512"
            :disabled="saving" show-word-limit placeholder="请指出需补正的字段或下一步操作" />
          <p>意见会随本版资料保留，申请人可见。请勿填写内部讨论或其他人的个人信息。</p>
        </template>
      </template>
      <template #footer>
        <el-button @click="dialog = false" :disabled="saving">关闭</el-button>
        <template v-if="selected?.status === 0">
          <el-button type="danger" plain :disabled="saving" @click="audit(-1)">驳回</el-button>
          <el-button type="primary" :loading="saving" @click="audit(1)">通过审核</el-button>
        </template>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
import { ref } from 'vue'
import ProfileReviews from '../../../../shared/ProfileReviews.vue'
import { useRouter, useRoute } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import { userApi, enterpriseApi, lawyerApi } from '@/api'
import { usePagedList } from '@/utils/usePagedList'

const props = defineProps({ enterprise: Boolean })
const router = useRouter()
const route = useRoute()
const kind = props.enterprise ? '企业' : '律师'
const api = props.enterprise ? enterpriseApi : lawyerApi
const fields = props.enterprise ? [
  ['enterpriseName', '企业名称', 185], ['creditCode', '统一社会信用代码', 190],
  ['enterpriseScale', '企业规模', 120], ['contactName', '联系人'], ['contactPhone', '联系电话'],
] : [
  ['lawFirm', '所属律所', 200], ['practiceCertNo', '执业证号', 170], ['specialty', '专业领域', 160],
  ['yearsExp', '执业年限'], ['description', '个人简介'],
]
const statuses = { 0: '待审核', 1: '已通过', '-1': '已驳回' }
const colors = { 0: 'warning', 1: 'success', '-1': 'danger' }
const filter = ref(Object.hasOwn(statuses, route.query.status) ? String(route.query.status) : '')
const { rows, loading, total, size, page, failed, load, search } = usePagedList(api.list, () => ({
  status: filter.value === '' ? undefined : Number(filter.value),
}))
const dialog = ref(false)
const selected = ref(null)
const nickname = ref('')
const saving = ref(false)
const remark = ref('')

function applyFilter() {
  router.replace({ query: filter.value === '' ? {} : { status: filter.value } })
  search()
}
async function open(row) {
  remark.value = ''
  selected.value = row
  dialog.value = true
  nickname.value = ''
  try {
    const account = await userApi.getById(row.userId)
    if (selected.value?.id === row.id) nickname.value = account.nickname || account.account
  } catch { /* Keep the profile readable even when the account no longer exists. */ }
}
async function audit(status) {
  if (saving.value || selected.value?.status !== 0) return
  const note = remark.value.trim()
  if (status === -1 && !note) {
    ElMessage.warning('请说明需要补正的资料')
    document.getElementById('decision-note')?.focus()
    return
  }
  const item = selected.value
  const decision = status === 1 ? '通过' : '驳回'
  saving.value = true
  try {
    await ElMessageBox.confirm('确认' + decision + '账号 #' + item.userId + ' 提交的第 ' + item.revision + ' 版资料？',
      '确认审核结论', { confirmButtonText: '确认' + decision, cancelButtonText: '再核对', type: 'warning' })
    if (!dialog.value || selected.value !== item) return
    await api.audit(item.id, status, item.revision, note)
    ElMessage.success('审核结果已保存，已通知申请人')
    dialog.value = false
    await load()
  } catch (error) {
    if (error.response?.status === 409) { dialog.value = false; await load() }
  } finally { saving.value = false }
}
</script>

<style scoped>
.el-radio-group { margin-bottom: 18px; }
label { display: block; font-weight: 600; margin: 14px 0 6px; }
label span { font-size: 12px; color: var(--gold); padding-left: 6px; font-weight: 400; }
:deep(.el-descriptions__content) { white-space: pre-wrap; }
p { margin-top: 14px; line-height: 1.7; color: var(--muted); }
@media(max-width: 480px) { .el-radio-group :deep(.el-radio-button__inner) { padding-inline: 11px; } }
</style>
