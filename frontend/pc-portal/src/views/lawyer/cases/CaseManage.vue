<template>
  <div class="case-manage">
    <div class="page-header">
      <h2>案件管理</h2>
      <p>承办案件台账 · 状态流转 · 进度跟踪</p>
      <el-button text type="primary" @click="$router.push('/lawyer')">返回律师工作台</el-button>
    </div>

    <el-row :gutter="16" style="margin-bottom:16px">
      <el-col :xs="12" :sm="6"><el-card shadow="never"><div class="stat"><span class="num">{{ stats.total ?? '—' }}</span><span class="lbl">全部案件</span></div></el-card></el-col>
      <el-col :xs="12" :sm="6"><el-card shadow="never"><div class="stat"><span class="num">{{ stats.inProgress ?? '—' }}</span><span class="lbl">承办中</span></div></el-card></el-col>
      <el-col :xs="12" :sm="6"><el-card shadow="never"><div class="stat"><span class="num">{{ stats.closed ?? '—' }}</span><span class="lbl">已结案</span></div></el-card></el-col>
      <el-col :xs="12" :sm="6"><el-card shadow="never"><div class="stat"><span class="num">{{ clientTotal ?? '—' }}</span><span class="lbl">客户总数</span></div></el-card></el-col>
    </el-row>

    <el-card>
      <template #header>
        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:12px">
          <div>
            <strong>案件列表</strong>
            <el-input v-model="keyword" placeholder="案件名称、当事人或案由" clearable style="width:220px;margin-left:12px" @keyup.enter="search" @clear="search" />
            <el-button style="margin-left:8px" @click="search">查询</el-button>
            <el-select v-model="filterStatus" placeholder="状态" clearable style="width:130px;margin-left:12px" @change="search">
              <el-option label="承办中" value="IN_PROGRESS" />
              <el-option label="已结案" value="CLOSED" />
              <el-option label="已归档" value="ARCHIVED" />
            </el-select>
          </div>
          <el-button type="primary" :disabled="!!appliedFilters.clientId && !filterClient" @click="openCreate">新建案件</el-button>
        </div>
      </template>
      <el-tag v-if="appliedFilters.caseId" closable @close="clearCase" style="margin: 0 8px 14px 0">
        指定案件 #{{ appliedFilters.caseId }}
      </el-tag>
      <div v-if="appliedFilters.clientId" class="customer-filter">
        <el-tag closable @close="clearClient">关联客户 #{{ appliedFilters.clientId }}</el-tag>
        <span>{{ filterClient?.clientName || (clientError ? '客户不可用' : '正在加载客户…') }}</span>
        <el-button v-if="clientError" link type="primary" @click="resolveClient">重新加载客户</el-button>
        <router-link to="/lawyer/clients">返回客户管理</router-link>
      </div>
      <el-alert v-if="loadError" :title="loadError" type="error" :closable="false" show-icon />
      <el-button v-if="loadError" text type="primary" @click="load()">重试加载</el-button>
      <el-table :data="cases" stripe v-loading="loading" :empty-text="loadError ? '暂时无法加载案件' : '暂无符合条件的案件'">
        <el-table-column prop="caseName" min-width="195" label="案件名称">
          <template #default="{ row }">
            <router-link class="case-open" :to="{ name: 'CaseWorkspace', params: { id: row.id }, query: searchQuery(appliedFilters, page, searchFields) }">
              <strong>{{ row.caseName }}</strong>
              <span>进入案件 · #{{ row.id }} ›</span>
            </router-link>
          </template>
        </el-table-column>
        <el-table-column label="当事人" min-width="185">
          <template #default="{ row }">
            <span>{{ row.clientName || '未填写' }}</span>
            <button v-if="row.clientId && row.linkedClientName" type="button" class="linked-client"
              @click="filterByClient(row.clientId)">
              关联客户 #{{ row.clientId }}{{ row.clientName !== row.linkedClientName ? ' · 现名 ' + row.linkedClientName : '' }}
            </button>
          </template>
        </el-table-column>
        <el-table-column prop="caseType" label="案由" width="160" />
        <el-table-column label="状态" width="100">
          <template #default="{ row }">
            <el-tag :type="statusTag(row.status)" size="small">{{ statusText(row.status) }}</el-tag>
          </template>
        </el-table-column>
        <el-table-column label="操作" width="215">
          <template #default="{ row }">
            <el-button size="small" :disabled="saving || busyIds.includes(row.id)" @click="openEdit(row)">编辑</el-button>
            <el-button v-if="row.status === 'IN_PROGRESS'" size="small" type="success" :loading="busyIds.includes(row.id)" @click="transition(row, 'CLOSE')">结案</el-button>
            <el-button v-if="row.status === 'CLOSED'" size="small" :loading="busyIds.includes(row.id)" @click="transition(row, 'ARCHIVE')">归档</el-button>
            <el-button v-if="row.status === 'ARCHIVED'" size="small" type="primary" :loading="busyIds.includes(row.id)" @click="transition(row, 'REOPEN')">重新承办</el-button>
          </template>
        </el-table-column>
      </el-table>
      <el-pagination v-if="total > 0" background layout="prev, pager, next, total" :total="total" :page-size="20" :current-page="page" @current-change="changePage" style="margin-top:16px;justify-content:center;flex-wrap:wrap" />
    </el-card>

    <el-dialog v-model="showDialog" :title="editingId ? '编辑案件' : '新建案件'" width="min(560px, 94vw)" @close="resetLookup">
      <el-form :model="form" :disabled="saving" label-position="top">
        <el-form-item label="案件名称"><el-input v-model.trim="form.caseName" maxlength="200" /></el-form-item>
        <el-form-item label="关联客户">
          <el-select v-model="form.clientId" clearable filterable remote :remote-method="findClients" :loading="choosing"
            placeholder="选填，可输入姓名或电话搜索" @visible-change="visible => visible && findClients('')" @change="useClient">
            <el-option v-for="client in options" :key="client.id" :value="client.id" :label="client.clientName + ' · #' + client.id">
              {{ client.clientName }} · #{{ client.id }}{{ client.phone ? ' · 尾号 ' + client.phone.slice(-4) : '' }}
            </el-option>
          </el-select>
        </el-form-item>
        <el-form-item label="当事人">
          <el-input v-model="form.clientName" maxlength="128" :disabled="!!form.clientId" />
          <p v-if="editingParty && editingParty.id === form.clientId && editingParty.renamed" class="fzt-sub">
            客户已更名，保留本案登记的当事人姓名。
          </p>
        </el-form-item>
        <el-form-item label="案由">
          <el-input v-model="form.caseType" maxlength="128" placeholder="如：合同纠纷、劳动争议..." />
        </el-form-item>
        <el-form-item label="案情描述"><el-input type="textarea" v-model="form.description" :rows="4" /></el-form-item>
        <el-form-item label="备注"><el-input v-model="form.remark" maxlength="512" /></el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="showDialog = false">取消</el-button>
        <el-button type="primary" :loading="saving" @click="save">保存</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
import { ref, reactive, computed, onMounted, watch, onBeforeUnmount } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import { consultationApi } from '@/api'
import { useUserStore } from '@/store/user'
import { readSearchState, searchQuery } from '@/utils/searchQuery'

const userStore = useUserStore()
const route = useRoute()
const router = useRouter()
const statuses = ['IN_PROGRESS', 'CLOSED', 'ARCHIVED']
const searchFields = { keyword: null, status: statuses, clientId: null, caseId: null }
function caseFilters(query) {
  const state = readSearchState(query, searchFields)
  for (const key of ['clientId', 'caseId']) {
    const id = state.filters[key]
    if (!/^[1-9][0-9]*$/.test(id) || !Number.isSafeInteger(Number(id))) delete state.filters[key]
  }
  return state
}
const initial = caseFilters(route.query)
const appliedFilters = ref(initial.filters)
const page = ref(initial.page)
const total = ref(0)
const keyword = ref(initial.filters.keyword || '')
const cases = ref([])
const clientTotal = ref(null)
const stats = ref({})
const loading = ref(false)
const loadError = ref('')
const filterStatus = ref(initial.filters.status || '')
const busyIds = ref([])
const showDialog = ref(false)
const saving = ref(false)
const editingId = ref(null)
const options = ref([])
const choosing = ref(false)
const filterClient = ref(null)
const clientError = ref(false)
let filterVersion = 0
async function resolveClient() {
  const version = ++filterVersion, account = scope.value, id = appliedFilters.value.clientId
  filterClient.value = null
  clientError.value = false
  if (!id || !lawyerId()) return
  try {
    const client = await consultationApi.clientById(id)
    if (!active || version !== filterVersion || account !== scope.value) return
    if (String(client?.id) === id) filterClient.value = client
    else clientError.value = true
  } catch {
    if (active && version === filterVersion && account === scope.value) clientError.value = true
  }
}
const editingParty = ref(null)
let lookup = 0
function resetLookup() {
  lookup++
  choosing.value = false
  options.value = []
  editingParty.value = null
}
async function findClients(value) {
  const request = ++lookup, owner = lawyerId(), currentScope = scope.value
  if (!owner) return
  choosing.value = true
  try {
    const result = await consultationApi.clientList({ lawyerId: owner, page: 1, size: 20, keyword: value.trim() || undefined })
    if (!active || request !== lookup || currentScope !== scope.value) return
    const clients = result.list || []
    const selected = options.value.find(client => client.id === form.clientId)
    options.value = selected && !clients.some(c => c.id === selected.id) ? [selected, ...clients] : clients
  } catch {
    if (request === lookup) options.value = options.value.filter(c => c.id === form.clientId)
  } finally { if (request === lookup) choosing.value = false }
}
function useClient(id) {
  const client = options.value.find(item => item.id === id)
  if (client) form.clientName = editingParty.value?.id === id ? editingParty.value.name : client.clientName
  else form.clientId = null
}
const form = reactive({ caseName: '', clientId: null, clientName: '', caseType: '', description: '', remark: '' })
let active = true, listVersion = 0, statsVersion = 0, clientsVersion = 0, writeEpoch = 0
const scope = computed(() => `${userStore.token || ''}:${lawyerId() || ''}`)

function lawyerId() {
  const id = userStore.userInfo?.userId
  return userStore.isLoggedIn && ((typeof id === 'number' && Number.isSafeInteger(id) && id > 0)
    || (typeof id === 'string' && /^[1-9]\d*$/.test(id))) ? id : null
}
function statusText(s) {
  return { IN_PROGRESS: '承办中', CLOSED: '已结案', ARCHIVED: '已归档' }[s] || s
}
function statusTag(s) {
  return { IN_PROGRESS: 'success', CLOSED: 'info', ARCHIVED: 'warning' }[s] || 'info'
}

onMounted(() => Promise.allSettled([load(false), loadStats(), loadClients()]))
watch(() => route.query, () => {
  const next = caseFilters(route.query)
  if (JSON.stringify(searchQuery(next.filters, next.page, searchFields)) === JSON.stringify(searchQuery(appliedFilters.value, page.value, searchFields))) return
  appliedFilters.value = next.filters
  filterStatus.value = next.filters.status || ''
  keyword.value = next.filters.keyword || ''
  page.value = next.page
  return load(false)
})
watch(() => scope.value, () => {
  writeEpoch++
  showDialog.value = false
  saving.value = false
  busyIds.value = []
  editingId.value = null
  filterVersion++
  filterClient.value = null
  resetLookup()
  Object.assign(form, { caseName: '', clientId: null, clientName: '', caseType: '', description: '', remark: '' })
  appliedFilters.value = {}
  keyword.value = ''
  filterStatus.value = ''
  page.value = 1
  cases.value = []
  total.value = 0
  stats.value = {}
  clientTotal.value = null
  return Promise.allSettled([load(), loadStats(), loadClients()])
})
watch(() => appliedFilters.value.clientId, resolveClient, { immediate: true, flush: 'sync' })
onBeforeUnmount(() => { active = false; filterVersion++; lookup++; listVersion++; statsVersion++; clientsVersion++; writeEpoch++ })

function syncQuery() {
  const query = searchQuery(appliedFilters.value, page.value, searchFields)
  const current = caseFilters(route.query)
  if (JSON.stringify(query) !== JSON.stringify(searchQuery(current.filters, current.page, searchFields))) router.replace({ query }).catch(() => {})
}
function filterByClient(id) {
  appliedFilters.value = { ...appliedFilters.value, clientId: String(id), caseId: undefined }
  page.value = 1
  return load()
}
function clearCase() {
  const { caseId, ...others } = appliedFilters.value
  appliedFilters.value = others
  page.value = 1
  return load()
}
function clearClient() {
  const { clientId, ...others } = appliedFilters.value
  appliedFilters.value = others
  page.value = 1
  return load()
}
function search() {
  appliedFilters.value = { caseId: appliedFilters.value.caseId, clientId: appliedFilters.value.clientId, keyword: keyword.value.trim() || undefined, status: filterStatus.value || undefined }
  page.value = 1
  return load()
}
function changePage(value) { page.value = value; return load() }

async function load(syncUrl = true) {
  const version = ++listVersion, owner = lawyerId(), currentScope = scope.value
  loadError.value = ''
  if (syncUrl) syncQuery()
  if (!owner) { cases.value = []; total.value = 0; loading.value = false; loadError.value = '请重新登录后查看案件'; return }
  loading.value = true
  try {
    const data = await consultationApi.caseList({ lawyerId: owner, ...appliedFilters.value, page: page.value, size: 20 })
    if (!active || version !== listVersion || currentScope !== scope.value) return
    const lastPage = Math.max(1, Math.ceil((data.total || 0) / 20))
    if (page.value > lastPage) {
      page.value = lastPage
      if (data.total > 0) return load()
      syncQuery()
    }
    cases.value = data.list || []
    total.value = data.total || 0
  } catch {
    if (!active || version !== listVersion || currentScope !== scope.value) return
    cases.value = []
    total.value = 0
    loadError.value = '加载案件失败，请重试'
  } finally {
    if (version === listVersion && currentScope === scope.value) loading.value = false
  }
}
async function loadStats() {
  const version = ++statsVersion, owner = lawyerId(), currentScope = scope.value
  stats.value = {}
  if (!owner) return
  try {
    const data = await consultationApi.caseStats(owner)
    if (active && version === statsVersion && currentScope === scope.value) stats.value = data || {}
  } catch { /* Unknown statistics remain unfilled. */ }
}
async function loadClients() {
  const version = ++clientsVersion, owner = lawyerId(), currentScope = scope.value
  clientTotal.value = null
  if (!owner) return
  try {
    const data = await consultationApi.clientList({ lawyerId: owner, page: 1, size: 1 })
    if (active && version === clientsVersion && currentScope === scope.value) clientTotal.value = typeof data.total === 'number' && data.total >= 0 ? data.total : null
  } catch { /* Unknown client counts remain unfilled. */ }
}

function openCreate() {
  if (saving.value || !lawyerId()) return
  const client = filterClient.value
  if (appliedFilters.value.clientId && !client) return
  editingId.value = null
  resetLookup()
  if (client) options.value = [client]
  Object.assign(form, { caseName: '', clientId: client?.id ?? null, clientName: client?.clientName || '', caseType: '', description: '', remark: '' })
  showDialog.value = true
}
function openEdit(row) {
  if (saving.value || !lawyerId() || busyIds.value.includes(row.id)) return
  editingId.value = row.id
  resetLookup()
  if (row.clientId) {
    const current = row.linkedClientName || row.clientName
    options.value = [{ id: row.clientId, clientName: current }]
    editingParty.value = { id: row.clientId, name: row.clientName, renamed: current !== row.clientName }
  }
  Object.assign(form, { caseName: row.caseName, clientId: row.clientId ?? null, clientName: row.clientName, caseType: row.caseType, description: row.description, remark: row.remark })
  showDialog.value = true
}
async function save() {
  if (saving.value) return
  if (!lawyerId()) { ElMessage.warning('请先登录'); return }
  const name = String(form.caseName || '').trim()
  if (!name) { ElMessage.warning('请填写案件名称'); return }
  const epoch = writeEpoch, currentScope = scope.value
  saving.value = true
  try {
    const payload = { ...form, caseName: name, lawyerId: lawyerId() }
    if (editingId.value) {
      await consultationApi.caseUpdate({ ...payload, id: editingId.value })
    } else {
      await consultationApi.caseCreate(payload)
    }
    if (!active || epoch !== writeEpoch || currentScope !== scope.value) return
    if (!editingId.value && appliedFilters.value.caseId) {
      appliedFilters.value = { ...appliedFilters.value, caseId: undefined }
      page.value = 1
    }
    ElMessage.success('保存成功')
    showDialog.value = false
    await Promise.allSettled([load(), loadStats()])
  } catch (error) {
    if (!active || epoch !== writeEpoch || currentScope !== scope.value) return
    if (error?.response?.status === 404 && appliedFilters.value.clientId) await resolveClient()
    if (!error?.response) ElMessage.error('保存失败，请重试')
  } finally {
    if (epoch === writeEpoch && currentScope === scope.value) saving.value = false
  }
}
async function transition(row, action) {
  if (!lawyerId() || busyIds.value.includes(row.id)) return
  if ({ IN_PROGRESS: 'CLOSE', CLOSED: 'ARCHIVE', ARCHIVED: 'REOPEN' }[row.status] !== action) return
  const epoch = writeEpoch, currentScope = scope.value
  busyIds.value = [...busyIds.value, row.id]
  try {
    await consultationApi.caseTransition(row.id, action)
    if (!active || epoch !== writeEpoch || currentScope !== scope.value) return
    ElMessage.success('操作成功')
    await Promise.allSettled([load(), loadStats()])
  } catch (e) {
    if (active && epoch === writeEpoch && currentScope === scope.value) ElMessage.error(e?.response?.data?.msg || '操作失败')
  } finally {
    if (epoch === writeEpoch && currentScope === scope.value) busyIds.value = busyIds.value.filter(id => id !== row.id)
  }
}
</script>

<style scoped>
.case-open { display: grid; gap: 2px; overflow-wrap: anywhere; }
.case-open span { font-size: 12px; color: var(--muted); }
.case-open:hover strong { text-decoration: underline; }
.case-manage { max-width: 1200px; margin: 0 auto; padding: 32px 20px; }
.customer-filter { display: flex; gap: 10px; align-items: center; flex-wrap: wrap; margin-bottom: 14px; font-size: 14px; overflow-wrap: anywhere; }
.linked-client { display: block; text-align: left; background: none; padding: 3px 0; border: 0; font-size: 13px; color: var(--green); overflow-wrap: anywhere; }
.linked-client:hover { text-decoration: underline; }
.page-header { margin-bottom: 24px; }
.page-header h2 { font-size: 24px; }
.page-header p { color: #666; margin-top: 4px; }
.stat { display: flex; flex-direction: column; align-items: center; padding: 8px 0; }
.stat .num { font-size: 28px; font-weight: 700; color: var(--green); }
.stat .lbl { color: #666; font-size: 13px; margin-top: 4px; }
</style>
