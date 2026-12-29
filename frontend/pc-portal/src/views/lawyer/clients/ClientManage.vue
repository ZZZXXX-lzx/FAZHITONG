<template>
  <div class="client-manage">
    <div class="page-header">
      <h2>客户管理</h2>
      <p>客户信息台账 · 案件检索</p>
      <el-button text type="primary" @click="$router.push('/lawyer')">返回律师工作台</el-button>
    </div>

    <el-card>
      <template #header>
        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:12px">
          <div>
            <strong>客户列表</strong>
            <el-input v-model="keyword" placeholder="搜索客户姓名/电话" clearable style="width:220px;margin-left:12px" @keyup.enter="search" @clear="search" />
            <el-button style="margin-left:8px" @click="search">查询</el-button>
          </div>
          <el-button type="primary" @click="openCreate">新增客户</el-button>
        </div>
      </template>
      <el-alert v-if="loadError" :title="loadError" type="error" :closable="false" show-icon />
      <el-button v-if="loadError" text type="primary" @click="load()">重试加载</el-button>
      <ResponsiveTable :data="clients" stripe :loading="loading" :empty-text="loadError ? '暂时无法加载客户' : '暂无符合条件的客户'" label="客户管理" :columns="recordColumns">
        <template #clientType="{ row }">
          <el-tag :type="row.clientType === 'ENTERPRISE' ? 'warning' : 'info'" size="small">
            {{ { ENTERPRISE: '企业', PERSONAL: '个人' }[row.clientType] || '类型未标注' }}
          </el-tag>
        </template>
        <template #actions="{ row }">
          <el-button type="primary" size="small" @click="linkedCases(row)">关联案件</el-button>
          <el-button size="small" :disabled="!row.clientName" @click="searchCases(row)">同名检索</el-button>
          <el-button size="small" :disabled="saving || deletingIds.includes(row.id)" @click="openEdit(row)">编辑</el-button>
          <el-button size="small" type="danger" :disabled="saving" :loading="deletingIds.includes(row.id)" @click="remove(row)">删除</el-button>
        </template>
      </ResponsiveTable>
      <el-pagination v-if="total > 0" background layout="prev, pager, next, total" :total="total" :page-size="20" :current-page="page" @current-change="changePage" style="margin-top:16px;justify-content:center;flex-wrap:wrap" />
    </el-card>

    <el-dialog v-model="showDialog" :title="editingId ? '编辑客户' : '新增客户'" width="480px">
      <el-form :model="form" :disabled="saving" label-width="100px">
        <el-form-item label="客户名称"><el-input v-model="form.clientName" maxlength="128" /></el-form-item>
        <el-form-item label="联系电话"><el-input v-model="form.phone" maxlength="32" /></el-form-item>
        <el-form-item label="类型">
          <el-select v-model="form.clientType" style="width:100%">
            <el-option label="个人" value="PERSONAL" />
            <el-option label="企业" value="ENTERPRISE" />
          </el-select>
        </el-form-item>
        <el-form-item label="备注"><el-input type="textarea" v-model="form.remark" :rows="3" maxlength="512" show-word-limit /></el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="showDialog = false">取消</el-button>
        <el-button type="primary" :loading="saving" @click="save">保存</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
import ResponsiveTable from '../../../../../shared/ResponsiveTable.vue'
import { ref, reactive, computed, onMounted, watch, onBeforeUnmount } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import { consultationApi } from '@/api'
import { useUserStore } from '@/store/user'
import { readSearchState, searchQuery } from '@/utils/searchQuery'

const recordColumns = [
  { prop: 'clientName', label: '客户名称', minWidth: 150 },
  { prop: 'phone', label: '联系电话', width: 160 },
  { prop: 'clientType', label: '类型', width: 100 },
  { prop: 'remark', label: '备注', minWidth: 135 },
  { prop: 'actions', label: '操作', width: 323 },
]

const userStore = useUserStore()
const route = useRoute()
const router = useRouter()
const searchFields = { keyword: null }
const initial = readSearchState(route.query, searchFields)
const appliedFilters = ref(initial.filters)
const page = ref(initial.page)
const total = ref(0)
const loadError = ref('')
const deletingIds = ref([])
const clients = ref([])
const loading = ref(false)
const keyword = ref(initial.filters.keyword || '')
const showDialog = ref(false)
const saving = ref(false)
const editingId = ref(null)
const form = reactive({ clientName: '', phone: '', clientType: 'PERSONAL', remark: '' })
let active = true, listVersion = 0, writeEpoch = 0
const scope = computed(() => `${userStore.token || ''}:${lawyerId() || ''}`)

function lawyerId() {
  const id = userStore.userInfo?.userId
  return userStore.isLoggedIn && ((typeof id === 'number' && Number.isSafeInteger(id) && id > 0)
    || (typeof id === 'string' && /^[1-9]\d*$/.test(id))) ? id : null
}

onMounted(() => load(false))
watch(() => route.query, () => {
  const next = readSearchState(route.query, searchFields)
  if (JSON.stringify(searchQuery(next.filters, next.page, searchFields)) === JSON.stringify(searchQuery(appliedFilters.value, page.value, searchFields))) return
  appliedFilters.value = next.filters
  keyword.value = next.filters.keyword || ''
  page.value = next.page
  return load(false)
})
watch(() => scope.value, () => {
  writeEpoch++
  showDialog.value = false
  saving.value = false
  editingId.value = null
  deletingIds.value = []
  Object.assign(form, { clientName: '', phone: '', clientType: 'PERSONAL', remark: '' })
  clients.value = []
  total.value = 0
  keyword.value = ''
  appliedFilters.value = {}
  page.value = 1
  return load()
})
onBeforeUnmount(() => { active = false; listVersion++; writeEpoch++ })

function syncQuery() {
  const query = searchQuery(appliedFilters.value, page.value, searchFields)
  const current = readSearchState(route.query, searchFields)
  if (JSON.stringify(query) !== JSON.stringify(searchQuery(current.filters, current.page, searchFields))) router.replace({ query }).catch(() => {})
}
function search() {
  appliedFilters.value = { keyword: keyword.value.trim() || undefined }
  page.value = 1
  return load()
}
function changePage(value) { page.value = value; return load() }
function linkedCases(row) {
  if (row.id) router.push({ path: '/lawyer/cases', query: { clientId: String(row.id) } })
}

function searchCases(row) {
  if (lawyerId() && row.clientName) return router.push({ path: '/lawyer/cases', query: { keyword: row.clientName } })
}

async function load(syncUrl = true) {
  const version = ++listVersion, owner = lawyerId(), currentScope = scope.value
  loadError.value = ''
  if (syncUrl) syncQuery()
  if (!owner) { clients.value = []; total.value = 0; loading.value = false; loadError.value = '请重新登录后查看客户'; return }
  loading.value = true
  try {
    const data = await consultationApi.clientList({ lawyerId: owner, ...appliedFilters.value, page: page.value, size: 20 })
    if (!active || version !== listVersion || currentScope !== scope.value) return
    const lastPage = Math.max(1, Math.ceil((data.total || 0) / 20))
    if (page.value > lastPage) {
      page.value = lastPage
      if (data.total > 0) return load()
      syncQuery()
    }
    clients.value = data.list || []
    total.value = data.total || 0
  } catch {
    if (!active || version !== listVersion || currentScope !== scope.value) return
    clients.value = []
    total.value = 0
    loadError.value = '加载客户失败，请重试'
  } finally {
    if (version === listVersion && currentScope === scope.value) loading.value = false
  }
}

function openCreate() {
  if (!lawyerId() || saving.value) return
  editingId.value = null
  Object.assign(form, { clientName: '', phone: '', clientType: 'PERSONAL', remark: '' })
  showDialog.value = true
}
function openEdit(row) {
  if (!lawyerId() || saving.value || deletingIds.value.includes(row.id)) return
  editingId.value = row.id
  Object.assign(form, { clientName: row.clientName || '', phone: row.phone || '', clientType: row.clientType || '', remark: row.remark || '' })
  showDialog.value = true
}
async function save() {
  if (saving.value || !lawyerId()) return
  const name = form.clientName.trim(), phone = form.phone.trim(), remark = form.remark.trim()
  if (!name || name.length > 128) { ElMessage.warning('客户名称请填写 1～128 个字符'); return }
  if (phone.length > 32 || remark.length > 512) { ElMessage.warning('电话最多 32 个字符，备注最多 512 个字符'); return }
  if (!['PERSONAL', 'ENTERPRISE'].includes(form.clientType)) { ElMessage.warning('请选择客户类型'); return }
  const epoch = writeEpoch, currentScope = scope.value
  saving.value = true
  try {
    const payload = { ...form, clientName: name, phone, remark, lawyerId: lawyerId() }
    if (editingId.value) {
      await consultationApi.clientUpdate({ ...payload, id: editingId.value })
    } else {
      await consultationApi.clientCreate(payload)
    }
    if (!active || epoch !== writeEpoch || currentScope !== scope.value) return
    ElMessage.success('保存成功')
    showDialog.value = false
    await load()
  } catch {
    if (active && epoch === writeEpoch && currentScope === scope.value) ElMessage.error('保存失败，请重试')
  } finally {
    if (epoch === writeEpoch && currentScope === scope.value) saving.value = false
  }
}
async function remove(row) {
  if (!lawyerId() || saving.value || deletingIds.value.includes(row.id)) return
  const epoch = writeEpoch, currentScope = scope.value
  deletingIds.value = [...deletingIds.value, row.id]
  try {
    try {
      await ElMessageBox.confirm(`确认删除客户「${row.clientName || '未命名'}」？关联案件会保留当事人姓名并解除关联。`, '删除客户', { type: 'warning', confirmButtonText: '删除', cancelButtonText: '取消' })
    } catch { return }
    if (!active || epoch !== writeEpoch || currentScope !== scope.value) return
    await consultationApi.clientDelete(row.id)
    if (!active || epoch !== writeEpoch || currentScope !== scope.value) return
    ElMessage.success('删除成功')
    await load()
  } catch {
    if (active && epoch === writeEpoch && currentScope === scope.value) ElMessage.error('删除失败，请重试')
  } finally {
    if (epoch === writeEpoch && currentScope === scope.value) deletingIds.value = deletingIds.value.filter(id => id !== row.id)
  }
}
</script>

<style scoped>
.client-manage { max-width: 1200px; margin: 0 auto; padding: 32px 20px; }
.page-header { margin-bottom: 24px; }
.page-header h2 { font-size: 24px; }
.page-header p { color: #666; margin-top: 4px; }
</style>
