<template>
  <div class="lawyer-home">
    <div class="page-header">
      <h2>律师工作台</h2>
      <p>跟进咨询、客户委托与案件进展</p>
      <el-button size="small" :loading="overviewLoading || consultLoading" @click="refresh">刷新工作台</el-button>
    </div>
    <el-alert v-if="overviewError" :title="overviewError" type="warning" :closable="false" show-icon />
    <div class="stat-grid" v-loading="overviewLoading">
      <el-card v-for="item in statCards" :key="item.label" shadow="hover" class="stat-card">
        <div class="stat-num">{{ item.value ?? '—' }}</div>
        <div class="stat-label">{{ item.label }}</div>
        <el-button text type="primary" @click="$router.push(item.to)">查看</el-button>
      </el-card>
    </div>
    <el-row :gutter="24">
      <el-col :xs="24" :sm="8">
        <el-card>
          <template #header>
            <strong>法律咨询</strong>
            <el-radio-group v-model="consultTab" size="small" style="margin-left:12px" @change="watchTab">
              <el-radio-button value="pending">公共待回复</el-radio-button>
              <el-radio-button value="mine">我的咨询</el-radio-button>
            </el-radio-group>
          </template>
          <div v-loading="consultLoading">
          <p v-if="needsApproval" class="fzt-sub">律师资料通过审核后可接收咨询及委托。<router-link to="/lawyer/profile">查看审核状态</router-link></p>
          <el-alert v-else-if="consultError" :title="consultError" type="error" :closable="false" />
          <div v-else-if="!consultLoading && consultList.length === 0" style="color:#999;padding:20px 0;text-align:center">暂无咨询</div>
          <div v-for="item in consultList" :key="item.id" class="consult-item">
            <p><strong>{{ item.title }}</strong>
              <el-tag :type="item.status === 1 ? 'success' : 'warning'" size="small" style="margin-left:4px">
                {{ item.consultationType === 'AI' ? 'AI咨询' : (item.status === 1 ? '已回复' : '待回复') }}
              </el-tag>
            </p>
            <p style="color:#999;font-size:13px">{{ formatTime(item.createTime) }}</p>
            <div style="margin-top:4px">
              <el-button size="small" @click="handleView(item)">查看详情</el-button>
              <el-button v-if="item.status === 0 && item.consultationType !== 'AI'" size="small" type="primary" @click="handleAnswer(item)">回复</el-button>
            </div>
          </div>
          </div>
          <el-pagination v-if="consultTotal > 10" small layout="prev, pager, next, total" :total="consultTotal" :page-size="10" :current-page="consultPage" @current-change="changeConsultPage" />
        </el-card>
      </el-col>
      <el-col :xs="24" :sm="8">
        <el-card>
          <template #header><strong>办案工具</strong></template>
          <div class="tool-actions">
          <el-button style="width:100%;margin-bottom:12px" @click="$router.push('/lawyer/templates')">文书起草</el-button>
          <el-button style="width:100%;margin-bottom:12px" @click="$router.push('/cases')">案例检索</el-button>
          <el-button style="width:100%;margin-bottom:12px" @click="$router.push('/lawyer/cases')">案件管理</el-button>
          <el-button style="width:100%;margin-bottom:12px" @click="$router.push('/lawyer/clients')">客户管理</el-button>
          <el-button style="width:100%;margin-bottom:12px" @click="$router.push('/lawyer/team')">团队管理</el-button>
          <el-button style="width:100%;margin-bottom:12px" @click="$router.push('/lawyer/entrustments')">收到的委托</el-button>
          <el-button style="width:100%" @click="$router.push('/lawyer/profile')">律师资料管理</el-button>
          </div>
        </el-card>
      </el-col>
      <el-col :xs="24" :sm="8">
        <el-card>
          <template #header><strong>最近建立的案件</strong></template>
          <div v-loading="overviewLoading">
            <p v-if="recentError" class="load-error">{{ recentError }}</p>
            <el-empty v-else-if="!overviewLoading && recentCases.length === 0" description="暂无案件" :image-size="60" />
            <div v-for="item in recentCases" :key="item.id" class="consult-item">
              <el-button link type="primary" @click="$router.push({ path: '/lawyer/cases', query: { keyword: item.caseName } })">{{ item.caseName }}</el-button>
              <p>{{ caseStatus(item.status) }} · {{ item.clientName || '未填写当事人' }}</p>
              <p class="stat-label">{{ formatTime(item.createTime) }}</p>
            </div>
          </div>
          <el-button text type="primary" @click="$router.push('/lawyer/cases')">进入案件管理</el-button>
        </el-card>
      </el-col>
    </el-row>
    <el-dialog v-model="answerDialog" title="回复咨询">
      <p><strong>{{ currentConsult?.title }}</strong></p>
      <p style="color:#666;margin:12px 0">{{ currentConsult?.question }}</p>
      <el-input type="textarea" v-model="answerContent" :disabled="answerSubmitting" :rows="6" placeholder="请输入回复内容..." />
      <template #footer>
        <el-button @click="answerDialog = false">取消</el-button>
        <el-button type="primary" :loading="answerSubmitting" @click="submitAnswer">提交回复</el-button>
      </template>
    </el-dialog>

    <el-dialog v-model="detailDialog" title="咨询详情" width="640px">
      <template v-if="detailItem">
        <p><strong>标题：</strong>{{ detailItem.title }}</p>
        <p><strong>类型：</strong>{{ detailItem.consultationType === 'AI' ? 'AI 咨询' : '律师咨询' }}</p>
        <p><strong>状态：</strong>
          <el-tag :type="detailItem.status === 1 ? 'success' : 'warning'" size="small">
            {{ detailItem.status === 1 ? '已回复' : '待回复' }}
          </el-tag>
        </p>
        <p><strong>提交时间：</strong>{{ formatTime(detailItem.createTime) }}</p>
        <el-divider />
        <h4>问题描述</h4>
        <p style="white-space:pre-wrap;background:#f5f7fa;padding:12px;border-radius:6px">{{ detailItem.question }}</p>
        <el-divider v-if="detailItem.answer" />
        <template v-if="detailItem.answer">
          <h4>回复内容</h4>
          <p style="white-space:pre-wrap;background:#f0f9ff;padding:12px;border-radius:6px">{{ detailItem.answer }}</p>
          <p v-if="detailItem.answerTime" style="color:#999;font-size:13px;margin-top:8px">回复时间：{{ formatTime(detailItem.answerTime) }}</p>
        </template>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
import { ref, computed, watch, onBeforeUnmount } from 'vue'
import { ElMessage } from 'element-plus'
import { consultationApi, userApi } from '@/api'
import { useUserStore } from '@/store/user'

const userStore = useUserStore()
const needsApproval = ref(false)
const consultTab = ref('pending')
const consultList = ref([])
const consultTotal = ref(0)
const consultPage = ref(1)
const consultLoading = ref(false)
const consultError = ref('')
const overviewLoading = ref(false)
const overviewError = ref('')
const caseStats = ref(null)
const clientTotal = ref(null)
const recentCases = ref([])
const recentError = ref('')
const answerSubmitting = ref(false)
const answerDialog = ref(false)
const currentConsult = ref(null)
const answerContent = ref('')
const detailDialog = ref(false)
const detailItem = ref(null)

let overviewVersion = 0, consultVersion = 0, detailVersion = 0, answerVersion = 0
let active = true
const lawyerId = computed(() => {
  const id = userStore.userInfo?.userId
  return userStore.isLoggedIn && ((typeof id === 'number' && Number.isSafeInteger(id) && id > 0)
    || (typeof id === 'string' && /^[1-9]\d*$/.test(id))) ? id : null
})
const scope = computed(() => `${userStore.token || ''}:${lawyerId.value || ''}`)
const count = value => typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null
const statCards = computed(() => [
  { label: '全部案件', value: count(caseStats.value?.total), to: '/lawyer/cases' },
  { label: '承办中', value: count(caseStats.value?.inProgress), to: { path: '/lawyer/cases', query: { status: 'IN_PROGRESS' } } },
  { label: '已结案', value: count(caseStats.value?.closed), to: { path: '/lawyer/cases', query: { status: 'CLOSED' } } },
  { label: '客户总数', value: clientTotal.value, to: '/lawyer/clients' },
])

function caseStatus(status) {
  return { IN_PROGRESS: '承办中', CLOSED: '已结案', ARCHIVED: '已归档' }[status] || '状态未标注'
}

async function loadOverview() {
  const version = ++overviewVersion, owner = lawyerId.value, currentScope = scope.value
  caseStats.value = null
  clientTotal.value = null
  recentCases.value = []
  recentError.value = ''
  overviewError.value = ''
  if (!owner) { overviewError.value = '登录信息不完整，请重新登录'; overviewLoading.value = false; return }
  overviewLoading.value = true
  const results = await Promise.allSettled([
    consultationApi.caseStats(owner),
    consultationApi.clientList({ lawyerId: owner, page: 1, size: 1 }),
    consultationApi.caseList({ lawyerId: owner, page: 1, size: 5 }),
  ])
  if (!active || version !== overviewVersion || currentScope !== scope.value) return
  if (results[0].status === 'fulfilled') caseStats.value = results[0].value
  if (results[1].status === 'fulfilled') clientTotal.value = count(results[1].value?.total)
  if (results[2].status === 'fulfilled') recentCases.value = results[2].value?.list || []
  else recentError.value = '最近案件加载失败，请刷新重试'
  if (results.some(result => result.status === 'rejected')) overviewError.value = '部分工作台数据加载失败，请刷新重试'
  overviewLoading.value = false
}

async function loadConsultations() {
  const version = ++consultVersion, owner = lawyerId.value, currentScope = scope.value
  consultList.value = []
  consultTotal.value = 0
  consultError.value = ''
  if (!owner) { consultError.value = '登录信息不完整，请重新登录'; consultLoading.value = false; return }
  consultLoading.value = true
  try {
    if (userStore.userType === 'LAWYER') {
      const info = await userApi.lawyer(owner)
      if (!active || version !== consultVersion || currentScope !== scope.value) return
      needsApproval.value = info?.status !== 1
      if (needsApproval.value) return
    }
    const params = { page: consultPage.value, size: 10 }
    const data = consultTab.value === 'pending'
      ? await consultationApi.pending(params) : await consultationApi.lawyer(owner, params)
    if (!active || version !== consultVersion || currentScope !== scope.value) return
    const lastPage = Math.max(1, Math.ceil((data.total || 0) / 10))
    if (consultPage.value > lastPage) {
      consultPage.value = lastPage
      if (data.total > 0) return loadConsultations()
    }
    consultList.value = data.list || []
    consultTotal.value = data.total || 0
  } catch {
    if (!active || version !== consultVersion || currentScope !== scope.value) return
    consultError.value = '咨询加载失败，请刷新重试'
  } finally {
    if (version === consultVersion && currentScope === scope.value) consultLoading.value = false
  }
}

function watchTab() { consultPage.value = 1; return loadConsultations() }
function changeConsultPage(page) { consultPage.value = page; return loadConsultations() }
function refresh() { return Promise.allSettled([loadOverview(), loadConsultations()]) }

watch(() => scope.value, () => {
  detailVersion++
  answerVersion++
  detailDialog.value = false
  detailItem.value = null
  answerDialog.value = false
  currentConsult.value = null
  answerContent.value = ''
  answerSubmitting.value = false
  consultPage.value = 1
  needsApproval.value = false
  consultTab.value = 'pending'
  return refresh()
}, { immediate: true })
onBeforeUnmount(() => { active = false; overviewVersion++; consultVersion++; detailVersion++; answerVersion++ })

function formatTime(time) {
  if (!time) return ''
  if (typeof time === 'string') return time.replace('T', ' ').substring(0, 19)
  return String(time)
}

function handleAnswer(item) {
  if (answerSubmitting.value || !lawyerId.value || item.status !== 0 || item.consultationType === 'AI') return
  currentConsult.value = item
  answerContent.value = ''
  answerDialog.value = true
}

async function handleView(item) {
  if (!lawyerId.value) return
  const version = ++detailVersion, currentScope = scope.value
  detailItem.value = null
  detailDialog.value = false
  try {
    const data = item.status === 0 && item.consultationType === 'LAWYER' && item.question
      ? item : await consultationApi.getById(item.id)
    if (!active || version !== detailVersion || currentScope !== scope.value) return
    detailItem.value = data
    detailDialog.value = true
  } catch {
    if (active && version === detailVersion && currentScope === scope.value) ElMessage.error('加载详情失败')
  }
}

async function submitAnswer() {
  if (answerSubmitting.value || !currentConsult.value || !lawyerId.value) return
  const answer = answerContent.value.trim()
  if (!answer) { ElMessage.warning('请输入回复内容'); return }
  const currentScope = scope.value
  const version = ++answerVersion
  answerSubmitting.value = true
  try {
    await consultationApi.answer(currentConsult.value.id, lawyerId.value, answer)
    if (!active || currentScope !== scope.value || version !== answerVersion) return
    ElMessage.success('回复成功')
    answerDialog.value = false
    answerContent.value = ''
    await loadConsultations()
  } catch {
    if (active && currentScope === scope.value && version === answerVersion) ElMessage.error('回复提交失败，请重试')
  } finally {
    if (currentScope === scope.value && version === answerVersion) answerSubmitting.value = false
  }
}
</script>

<style scoped>
.lawyer-home { max-width: 1200px; margin: 0 auto; padding: 32px 20px; }
.page-header { margin-bottom: 24px; }
.page-header h2 { font-size: 24px; }
.page-header p { color: #666; }
.consult-item { padding: 12px 0; border-bottom: 1px solid #f0f0f0; }
.consult-item:last-child { border-bottom: none; }
.stat-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 16px; margin-bottom: 20px; }
.stat-card { text-align: center; }
.stat-num { font-size: 26px; font-weight: 700; }
.stat-label { color: #999; font-size: 13px; margin-top: 6px; }
.load-error { color: #b45309; font-size: 13px; }
.tool-actions { display: grid; gap: 12px; }
.tool-actions :deep(.el-button) { margin: 0 !important; }
@media (max-width: 768px) {
  .stat-grid { grid-template-columns: repeat(2, 1fr); }
}
</style>
