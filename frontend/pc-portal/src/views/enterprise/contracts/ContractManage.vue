<template>
  <div class="contracts">
    <router-link class="return" to="/enterprise">‹ 企业工作台</router-link>
    <div class="fzt-heading">
      <div><h1>合同管理</h1><p>跟踪正文版本、审查记录与签署进度</p></div>
      <div class="fzt-actions">
        <router-link to="/enterprise/obligations">履约清单 ›</router-link>
        <el-button @click="showQuick = true" :icon="DocumentChecked">快速审查</el-button>
        <el-button type="primary" :icon="Plus" @click="showCreate = true">新建合同</el-button>
      </div>
    </div>

    <details v-if="expiring.length" class="reminder">
      <summary>有 {{ expiring.length }} 份待签署或已签署合同将在 30 天内到期</summary>
      <router-link v-for="item in expiring" :key="item.id" :to="detailPath(item.id)">{{ item.title }} · {{ item.expireDate }}</router-link>
    </details>
    <div class="fzt-panel">
      <form class="fzt-actions" @submit.prevent="search(1)">
        <el-input v-model="keyword" :prefix-icon="Search" placeholder="合同名称、编号或签约方" clearable maxlength="150" @clear="search(1)" />
        <el-select v-model="status" aria-label="合同状态" placeholder="全部状态" clearable @change="search(1)">
          <el-option v-for="(name, key) in statuses" :key="key" :value="key" :label="name" />
        </el-select>
        <el-button type="primary" native-type="submit">查询</el-button>
        <el-button @click="reset">重置</el-button>
        <span class="fzt-sub count">共 {{ total }} 份合同</span>
      </form>
      <div v-loading="loading" class="list">
        <div v-if="failed" class="empty">合同加载失败 <el-button link type="primary" @click="load">重试</el-button></div>
        <template v-else-if="items.length">
          <div class="row labels"><span>合同名称 / 编号</span><span>甲方 / 乙方</span><span>合同金额</span><span>到期日期</span><span>状态</span><span></span></div>
          <router-link class="row item" v-for="item in items" :key="item.id" :to="detailPath(item.id)">
            <div class="title"><strong>{{ item.title }}</strong><small>{{ item.contractNo || '未编号' }} · {{ item.revision ? 'V' + item.revision : '未录入正文' }}</small></div>
            <div class="parties">{{ item.partyA || '未填写甲方' }}<small>{{ item.partyB || '未填写乙方' }}</small></div>
            <div class="amount">{{ item.amount || '—' }}</div>
            <div class="date">{{ item.expireDate || '—' }}<small v-if="['SIGNED','PENDING_SIGN'].includes(item.status)">{{ expiresIn(item.daysToExpire) }}</small></div>
            <div class="status"><el-tag :type="statusColor[item.status]">{{ statuses[item.status] || item.status }}</el-tag></div>
            <el-icon><ArrowRight /></el-icon>
          </router-link>
        </template>
        <el-empty v-else-if="!loading" :description="keyword || status ? '没有找到匹配的合同' : '还没有合同，创建第一份草稿开始管理'">
          <el-button v-if="keyword || status" @click="reset">清除筛选</el-button>
          <el-button v-else type="primary" plain @click="showCreate = true">创建草稿</el-button>
        </el-empty>
      </div>
      <el-pagination v-if="total > pageSize" background layout="prev, pager, next" :pager-count="5"
        :page-size="pageSize" :total="total" :current-page="page" @current-change="search" />
    </div>

    <el-dialog v-model="showCreate" title="新建合同" width="710px" top="6vh" :close-on-click-modal="false">
      <el-form label-position="top" :model="form" class="new-contract" @submit.prevent="create">
        <el-form-item label="合同名称" required><el-input v-model.trim="form.title" placeholder="输入合同名称" maxlength="256" /></el-form-item>
        <el-form-item label="合同编号"><el-input v-model.trim="form.contractNo" maxlength="64" /></el-form-item>
        <el-form-item label="甲方"><el-input v-model.trim="form.partyA" maxlength="128" /></el-form-item>
        <el-form-item label="乙方"><el-input v-model.trim="form.partyB" maxlength="128" /></el-form-item>
        <el-form-item label="签署日期"><el-date-picker v-model="form.signDate" type="date" value-format="YYYY-MM-DD" /></el-form-item>
        <el-form-item label="到期日期"><el-date-picker v-model="form.expireDate" type="date" value-format="YYYY-MM-DD" /></el-form-item>
        <el-form-item label="合同金额"><el-input v-model.trim="form.amount" maxlength="64" placeholder="注明币种和金额" /></el-form-item>
        <el-form-item label="合同正文（选填）" class="full">
          <el-input type="textarea" v-model="form.content" :rows="7" maxlength="50000" show-word-limit
            placeholder="粘贴正文可直接生成 V1。也可以先保存信息，稍后补充正文。" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="showCreate = false">取消</el-button>
        <el-button type="primary" :loading="creating" @click="create">保存草稿</el-button>
      </template>
    </el-dialog>

    <el-dialog v-model="showQuick" title="快速审查" width="690px" :close-on-click-modal="false">
      <template v-if="!quickResult">
        <p class="fzt-sub">请先删除敏感信息。快速审查会保留审查记录，若要跟踪版本，请先新建合同。</p>
        <el-select v-model="dimension" aria-label="审查维度" class="dimension">
          <el-option v-for="(name, key) in dimensions" :value="key" :key="key" :label="name" />
        </el-select>
        <el-input type="textarea" v-model="quickText" placeholder="粘贴待审查的合同文本" :rows="12" maxlength="50000" show-word-limit />
      </template>
      <ReviewResult v-else :result="quickResult" />
      <template #footer>
        <el-button v-if="quickResult" @click="quickResult = null">返回编辑</el-button>
        <el-button v-else type="primary" :loading="reviewing" :disabled="!quickText.trim()" @click="review">开始审查</el-button>
        <el-button @click="showQuick = false">关闭</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
import { ref, reactive, onMounted, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import { Search, Plus, ArrowRight, DocumentChecked } from '@element-plus/icons-vue'
import { contractApi } from '@/api'
import { dimensions, expiresIn, statusColor, statuses } from '@/utils/contracts'
import { readSearchState, searchQuery } from '@/utils/searchQuery'
import ReviewResult from './ReviewResult.vue'

const route = useRoute()
const router = useRouter()
const fields = { keyword: null, status: Object.keys(statuses) }
const keyword = ref('')
const status = ref('')
const page = ref(1)
const pageSize = 12
const total = ref(0)
const items = ref([])
const expiring = ref([])
const loading = ref(true)
const failed = ref(false)
const showCreate = ref(false)
const creating = ref(false)
const form = reactive({ title: '', contractNo: '', partyA: '', partyB: '', amount: '', signDate: null, expireDate: null, content: '' })
const showQuick = ref(false)
const quickText = ref('')
const dimension = ref('GENERAL')
const quickResult = ref(null)
const reviewing = ref(false)
let sequence = 0

const detailPath = id => ({ path: '/enterprise/contracts/' + id, query: route.query })

async function load() {
  const request = ++sequence
  const state = readSearchState(route.query, fields)
  page.value = state.page
  keyword.value = state.filters.keyword || ''
  status.value = state.filters.status || ''
  loading.value = true
  failed.value = false
  try {
    const data = await contractApi.enterpriseList({ ...state.filters, page: page.value, size: pageSize })
    if (request !== sequence) return
    items.value = data.list || []
    total.value = data.total || 0
    if (page.value > 1 && !items.value.length) search(1)
  } catch {
    if (request === sequence) { failed.value = true; total.value = 0 }
  } finally {
    if (request === sequence) loading.value = false
  }
}

function search(target) {
  const to = { path: route.path, query: searchQuery({ keyword: keyword.value.trim(), status: status.value }, target, fields) }
  if (router.resolve(to).fullPath === route.fullPath) load()
  else router.replace(to)
}
function reset() {
  keyword.value = ''
  status.value = ''
  search(1)
}

async function create() {
  if (creating.value) return
  if (!form.title) return ElMessage.warning('请填写合同名称')
  if (form.signDate && form.expireDate && form.signDate > form.expireDate) return ElMessage.warning('到期日不能早于签署日')
  creating.value = true
  try {
    const saved = await contractApi.createEnterprise({ ...form })
    showCreate.value = false
    await router.push('/enterprise/contracts/' + saved.id)
  } catch { /* Preserve the form for correction. */ }
  finally { creating.value = false }
}

async function review() {
  if (reviewing.value || !quickText.value.trim()) return
  reviewing.value = true
  try { quickResult.value = await contractApi.aiReview(quickText.value, dimension.value) }
  catch { /* Allow retry. */ }
  finally { reviewing.value = false }
}

watch(() => route.query, load, { immediate: true })
onMounted(async () => {
  try { expiring.value = await contractApi.expiring() } catch { /* Reminders are optional. */ }
})
</script>

<style scoped>
.contracts { width: min(1200px, calc(100% - 48px)); margin: 24px auto 48px; }
.return { display: inline-block; font-size: 14px; margin-bottom: 13px; }
.reminder { border: 1px solid #efdfc1; border-radius: 10px; padding: 12px 18px; background: #fff8ec; color: #83561f; margin-bottom: 18px; font-size: 14px; }
summary { cursor: pointer; }
.reminder a { display: block; margin-top: 5px; overflow-wrap: anywhere; }
form .el-input { width: min(100%, 330px); }
form .el-select { width: 144px; }
.count { margin-left: auto; }
.list { min-height: 185px; margin-top: 22px; }
.empty { text-align: center; padding: 40px 0; }
.row { display: grid; grid-template-columns: 2fr 1.5fr 1fr 1fr .75fr 16px; align-items: center; gap: 20px; padding: 17px 14px; color: var(--ink); font-size: 14px; border-bottom: 1px solid var(--line); overflow-wrap: anywhere; }
.row small { display: block; font-size: 12px; color: var(--muted); margin-top: 4px; }
.row .date small { color: var(--gold); }
.labels { background: var(--paper); padding-block: 12px; border-radius: 7px; font-size: 13px; color: var(--muted); }
.item:hover { background: #f5faf8; }
.item strong { color: var(--green); font-size: 15px; }
.el-pagination { margin-top: 20px; }
.new-contract { display: grid; grid-template-columns: 1fr 1fr; column-gap: 22px; }
.new-contract .el-input, .new-contract :deep(.el-date-editor) { width: 100%; }
.full { grid-column: 1 / -1; }
.dimension { width: 160px; margin: 16px 0; }
@media(max-width: 800px) {
  .contracts { width: calc(100% - 28px); margin-top: 14px; }
  .row { grid-template-columns: 1fr auto; gap: 6px 14px; padding: 16px 0; }
  .status { grid-column: 2; grid-row: 1; }
  .parties { grid-row: 2 / span 2; }
  .date, .amount { text-align: right; font-size: 13px; }
  .labels, .row > .el-icon, .count { display: none; }
  form .el-input { width: 100%; }
  form .el-select { flex: 1; min-width: 105px; }
}
@media(max-width: 520px) { .new-contract { grid-template-columns: 1fr; } }
</style>
