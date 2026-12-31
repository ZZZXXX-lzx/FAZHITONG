<template>
  <div class="consultation-page">
    <div class="page-header">
      <h2>法律咨询</h2>
      <p>在线提问并查看咨询记录。请勿提交身份证号、联系方式或其他敏感信息。</p>
    </div>

    <!-- 快速问题引导 -->
    <div class="quick-questions">
      <span class="qq-label">不知道该问什么？试试：</span>
      <button v-for="q in quickQuestions" :key="q" type="button" class="qq" @click="question = q">{{ q }}</button>
    </div>

    <el-row :gutter="24">
      <el-col :xs="24" :sm="12">
        <el-card>
          <template #header><strong>智能咨询</strong></template>
          <p style="color:#666;margin-bottom:16px">系统会保存咨询记录。智能答复仅供参考，重要事项请向律师核实。</p>
          <el-input
            type="textarea"
            v-model="question"
            :rows="5"
            placeholder="请描述您的法律问题，例如：房东不退押金算违法吗？..."
            maxlength="1000" show-word-limit
          />
          <Dictation v-if="native" v-model="question" />
          <aside v-if="question.trim()" class="preflight" aria-label="提问前核对">
            <strong>提问前核对 · {{ check.scene }}</strong>
            <p>{{ check.followup }}</p>
            <p v-if="check.missing.length">可补充 {{ check.missing.join('、') }}</p>
            <div v-if="check.masked !== question" class="sensitive">
              <p>发现疑似联系方式或长号码。遮盖后请核对姓名、地址和金额。</p>
              <el-button size="small" @click="question = check.masked">遮盖号码和邮箱</el-button>
            </div>
            <small>本机按关键词提示，点击“立即咨询”才提交。</small>
          </aside>
          <div class="ai-actions">
            <el-button type="primary" :loading="aiLoading" @click="askAI">立即咨询</el-button>
            <el-button v-if="question" @click="question = ''">清空</el-button>
          </div>
          <el-divider />
          <div v-if="aiLoading" class="answer-box loading-box">
            <el-skeleton :rows="3" animated />
          </div>
          <div v-else-if="aiAnswer" class="answer-box">
            <div class="answer-head"><strong>{{ sourceLabel(answerSource) }}</strong><el-tag size="small" type="success">已保存为咨询记录</el-tag></div>
            <p v-if="submitted !== question.trim()" role="status">输入已修改，以下答复对应上一次提交。</p>
            <p style="white-space:pre-wrap">{{ aiAnswer }}</p>
          </div>
        </el-card>
      </el-col>
      <el-col :xs="24" :sm="12">
        <el-card>
          <template #header><strong>律师在线咨询</strong></template>
          <p style="color:#666;margin-bottom:16px">提交后，平台审核通过的律师可以查看问题并回复。</p>
          <router-link v-if="!userStore.isLoggedIn" :to="{ path: '/login', query: { redirect: '/consultation' } }">
            登录后发起律师咨询或查看记录
          </router-link>
          <template v-else>
            <el-button type="success" @click="showLawyerDialog = true">发起律师咨询</el-button>
            <el-divider />

            <div class="tabs-row">
              <button
                type="button"
                v-for="t in tabs"
                :aria-pressed="activeTab === t.key"
                :key="t.key"
                class="tab-chip"
                :class="{ active: activeTab === t.key }"
                @click="switchTab(t.key)"
              >{{ t.label }}</button>
            </div>

            <div class="consult-list" v-loading="listLoading">
              <button v-for="item in myConsultations" :key="item.id" class="consult-item" type="button" @click="viewDetail(item)">
                <span class="consult-title">
                  <strong>{{ item.title }}</strong>
                  <span class="consult-tags">
                    <el-tag v-if="item.consultationType === 'LAWYER'" size="small" type="warning" effect="plain">律师</el-tag>
                    <el-tag v-else size="small" type="info" effect="plain">{{ sourceLabel(item.answerSource) }}</el-tag>
                    <el-tag :type="item.status === 1 ? 'success' : 'warning'" size="small">{{ item.status === 1 ? '已回复' : '待回复' }}</el-tag>
                  </span>
                </span>
                <span class="consult-answer" v-if="item.answer">{{ item.answer }}</span>
                <span class="consult-time">{{ formatTime(item.createTime) }}</span>
              </button>
              <div v-if="listFailed" class="load-more" role="alert">
                咨询记录加载失败
                <el-button text type="primary" @click="loadMyConsultations(!page)">重试</el-button>
              </div>
              <el-empty v-else-if="!listLoading && !myConsultations.length" :description="activeTab ? '该分类下暂无咨询记录' : '暂无咨询记录'" :image-size="72" />
            </div>
            <div v-if="hasMore && !listFailed" class="load-more">
              <el-button text type="primary" :loading="moreLoading" @click="loadMyConsultations()">加载更多</el-button>
            </div>
          </template>
        </el-card>
      </el-col>
    </el-row>

    <!-- 发起律师咨询 -->
    <el-dialog v-model="showLawyerDialog" :show-close="!lawyerLoading" :close-on-click-modal="!lawyerLoading" :close-on-press-escape="!lawyerLoading" title="发起律师咨询" :width="isMobile ? '94%' : '520px'">
      <el-form :disabled="lawyerLoading" label-position="top" @submit.prevent="submitLawyerConsult">
        <el-form-item label="标题"><el-input maxlength="256" v-model="lawyerConsult.title" placeholder="一句话概括问题" /></el-form-item>
        <el-form-item label="问题描述"><el-input type="textarea" maxlength="10000" v-model="lawyerConsult.question" :rows="5" placeholder="请详细描述情况，便于律师快速判断" /></el-form-item>
      </el-form>
      <template #footer>
        <el-button :disabled="lawyerLoading" @click="showLawyerDialog = false">取消</el-button>
        <el-button type="primary" :loading="lawyerLoading" @click="submitLawyerConsult">提交</el-button>
      </template>
    </el-dialog>

    <!-- 咨询详情 -->
    <el-dialog v-model="detailVisible" title="咨询详情" :width="isMobile ? '94%' : '700px'">
      <el-skeleton v-if="detailLoading" :rows="4" animated />
      <div v-else-if="!detailItem" role="alert">加载详情失败 <el-button text type="primary" @click="viewDetail(selected)">重试</el-button></div>
      <template v-else>
        <p><strong>标题：</strong>{{ detailItem.title }}</p>
        <p><strong>类型：</strong>{{ detailItem.consultationType === 'LAWYER' ? '律师咨询' : sourceLabel(detailItem.answerSource) }}</p>
        <p><strong>状态：</strong><el-tag :type="detailItem.status === 1 ? 'success' : 'warning'" size="small">{{ detailItem.status === 1 ? '已回复' : '待回复' }}</el-tag></p>
        <p><strong>提交时间：</strong>{{ formatTime(detailItem.createTime) }}</p>
        <el-divider />
        <h4>问题描述</h4>
        <p class="pre-block">{{ detailItem.question }}</p>
        <template v-if="detailItem.answer">
          <el-divider />
          <h4>回复内容</h4>
          <div class="answer-box"><p style="white-space:pre-wrap">{{ detailItem.answer }}</p></div>
          <p v-if="detailItem.answerTime" class="answer-time">回复时间：{{ formatTime(detailItem.answerTime) }}</p>
        </template>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
import { ref, computed, onMounted, onBeforeUnmount, defineAsyncComponent } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import { consultationApi } from '@/api'
import { useUserStore } from '@/store/user'
import { preflight } from './preflight'
import { useMobile } from '@/utils/device'

const native = import.meta.env.MODE === "mobile"
const Dictation = defineAsyncComponent(() => import("./Dictation.vue"))
const router = useRouter()
const userStore = useUserStore()
const isMobile = useMobile()

const question = ref('')
const check = computed(() => preflight(question.value))
const submitted = ref('')
const aiAnswer = ref('')
const aiLoading = ref(false)
const lawyerLoading = ref(false)
const answerSource = ref('')
const sourceLabel = source => ({ RULE: '规则参考', AI: 'AI 回复', LAWYER: '律师回复' })[source] || '智能咨询'
const showLawyerDialog = ref(false)
const lawyerConsult = ref({ title: '', question: '' })
const detailLoading = ref(false)
const selected = ref(null)
const detailVisible = ref(false)
const detailItem = ref(null)

const quickQuestions = [
  '房东不退押金怎么办？',
  '试用期无故被辞退能索赔吗？',
  '借款利息超过多少算高利贷？',
  '交通事故责任如何划分？',
]

// 记录分页
const myConsultations = ref([])
const listLoading = ref(false)
const moreLoading = ref(false)
const listFailed = ref(false)
const page = ref(0)
const pageSize = 10
const pageTotal = ref(0)
const activeTab = ref('')
const tabs = [
  { key: '', label: '全部', params: {} },
  { key: 'AI', label: 'AI咨询', params: { type: 'AI' } },
  { key: 'LAWYER', label: '律师咨询', params: { type: 'LAWYER' } },
  { key: 'pending', label: '待回复', params: { status: 0 } },
  { key: 'answered', label: '已回复', params: { status: 1 } },
]
const hasMore = computed(() => page.value * pageSize < pageTotal.value)
let listRequest = 0
let detailRequest = 0
let disposed = false
onMounted(() => loadMyConsultations(true))
onBeforeUnmount(() => {
  disposed = true
  listRequest++
  detailRequest++
})

function switchTab(key) {
  if (key === activeTab.value && !listFailed.value) return
  activeTab.value = key
  loadMyConsultations(true)
}

async function loadMyConsultations(reset = false) {
  if (disposed || !userStore.isLoggedIn) return
  if (!reset && (listLoading.value || moreLoading.value || !hasMore.value)) return
  const request = ++listRequest
  if (reset) {
    page.value = pageTotal.value = 0
    myConsultations.value = []
  }
  const next = page.value + 1
  const { params } = tabs.find(tab => tab.key === activeTab.value)
  listLoading.value = reset
  moreLoading.value = !reset
  listFailed.value = false
  try {
    const data = await consultationApi.my({ ...params, page: next, size: pageSize })
    if (request !== listRequest) return
    page.value = next
    pageTotal.value = data.total
    const seen = new Set(myConsultations.value.map(item => item.id))
    myConsultations.value.push(...data.list.filter(item => !seen.has(item.id)))
  } catch {
    if (request === listRequest) listFailed.value = true
  } finally {
    if (request === listRequest) listLoading.value = moreLoading.value = false
  }
}

async function askAI() {
  if (!userStore.isLoggedIn) {
    ElMessage.warning('请先登录后使用 AI 咨询')
    router.push({ path: '/login', query: { redirect: '/consultation' } })
    return
  }
  const q = question.value.trim()
  if (!q) {
    ElMessage.warning('请输入您要咨询的问题')
    return
  }
  if (aiLoading.value) return
  aiLoading.value = true
  aiAnswer.value = ''
  try {
    const data = await consultationApi.create({ title: Array.from(q).slice(0, 20).join(''), question: q, type: 'AI' })
    submitted.value = q
    answerSource.value = data.answerSource
    aiAnswer.value = data.answer || '咨询已保存'
    activeTab.value = 'AI'
    loadMyConsultations(true)
  } catch { /* Keep the question for retry. */ }
  finally {
    aiLoading.value = false
  }
}

async function submitLawyerConsult() {
  if (!userStore.isLoggedIn) {
    ElMessage.warning('请先登录后发起律师咨询')
    return
  }
  if (!lawyerConsult.value.title.trim() || !lawyerConsult.value.question.trim()) {
    ElMessage.warning('请填写完整信息')
    return
  }
  if (lawyerLoading.value) return
  lawyerLoading.value = true
  try {
    await consultationApi.create({ title: lawyerConsult.value.title, question: lawyerConsult.value.question, type: 'LAWYER' })
    ElMessage.success('咨询已提交，律师将尽快回复')
    showLawyerDialog.value = false
    lawyerConsult.value = { title: '', question: '' }
    activeTab.value = 'LAWYER'
    loadMyConsultations(true)
  } catch { /* Preserve the question for retry. */ }
  finally { lawyerLoading.value = false }
}

async function viewDetail(item) {
  const request = ++detailRequest
  selected.value = item
  detailItem.value = null
  detailVisible.value = detailLoading.value = true
  try {
    const detail = await consultationApi.getById(item.id)
    if (request === detailRequest) detailItem.value = detail
  } catch { /* Show the retry action in the dialog. */ }
  finally {
    if (request === detailRequest) detailLoading.value = false
  }
}

function formatTime(time) {
  if (!time) return ''
  if (typeof time === 'string') return time.replace('T', ' ').substring(0, 19)
  return String(time)
}
</script>

<style scoped>
.preflight { margin:12px 0; padding:14px; border-radius:10px; background:#eff7f4; color:#174d41; font-size:14px; line-height:1.65; overflow-wrap:anywhere }
.preflight p { margin:4px 0 }
.preflight small { color:#50665f }
.sensitive { color:#874413; padding:8px 0 }

.consultation-page { max-width: 1200px; margin: 0 auto; padding: 32px 20px; }
.page-header { margin-bottom: 24px; }
.page-header h2 { font-size: 24px; }
.page-header p { color: #666; }
.quick-questions { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; margin-bottom: 18px; }
.qq-label { font-size: 13px; color: #888; }
.qq { cursor: pointer; padding: 5px 9px; border: 1px solid var(--el-color-primary-light-7); background: white; color: var(--green); font-size: 13px; border-radius: 4px; }
.qq:hover { background: #edf7f4; }
.consultation-page { overflow-wrap: anywhere; }
.consultation-page :deep(.el-col) { min-width: 0; }
.consult-item:focus-visible, .qq:focus-visible, .tab-chip:focus-visible { outline: 2px solid var(--green); outline-offset: -2px; }
.ai-actions { margin-top: 12px; }
.answer-box { background: #edf7f4; padding: 16px; border-radius: 8px; white-space: pre-wrap; }
.loading-box { padding: 8px; }
.answer-head { display: flex; align-items: center; gap: 8px; margin-bottom: 8px; }
.tabs-row { display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 12px; }
.tab-chip { border: 0; font-size: 13px; padding: 4px 12px; border-radius: 14px; background: #f2f3f5; color: #555; cursor: pointer; transition: all .2s; }
.tab-chip.active { background: var(--green); color: #fff; }
.consult-list { min-height: 120px; }
.consult-item:hover { background: #f6fafa; }
.consult-item { display: block; width: 100%; text-align: left; color: inherit; background: none; border: 0; font: inherit; overflow-wrap: anywhere; padding: 12px 4px; border-bottom: 1px solid #eee; cursor: pointer; }
.consult-item:last-child { border-bottom: none; }
.consult-title { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 10px; align-items: flex-start; }
.consult-tags { display: inline-flex; flex-wrap: wrap; gap: 4px; white-space: nowrap; }
.consult-answer { color: #666; font-size: 13px; margin-top: 6px; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
.consult-time { display: block; color: #666; font-size: 12px; margin-top: 6px; }
.load-more { text-align: center; margin-top: 8px; }
.pre-block { white-space: pre-wrap; background: #f5f7fa; padding: 12px; border-radius: 6px; }
.answer-time { color: #999; font-size: 13px; margin-top: 8px; }
@media (max-width: 560px) {
  .consultation-page { padding: 16px 12px; }
  .consult-title { flex-direction: column; gap: 4px; }
}
</style>