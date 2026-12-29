<template>
  <div class="workspace">
    <div class="fzt-heading">
      <div><h1>企业工作台</h1><p>管理合同、合规与企业法律事务</p></div>
      <div class="fzt-actions">
        <router-link class="el-button el-button--primary" to="/agenda">我的日程</router-link>
        <el-button :icon="Refresh" :loading="loading || deadlines?.loading || plans?.loading" @click="refresh">刷新</el-button>
      </div>
    </div>
    <div v-if="summaryFailed" class="fzt-panel fzt-actions" role="alert">
      企业统计加载失败
      <el-button link type="primary" :loading="loading" @click="load">重新加载统计</el-button>
    </div>
    <section v-else class="stats" v-loading="loading">
      <router-link v-for="[key, label, to] in stats" :key="key" :to="to">
        <span>{{ label }}</span><strong>{{ summary?.[key] ?? '—' }}</strong>
      </router-link>
    </section>

    <AgendaWeek v-if="user.token" :key="'week:' + user.token" ref="week" />
    <ObligationSummary ref="plans" :key="user.token + user.userInfo.userId" />
    <EnterpriseDeadlines ref="deadlines" :key="user.token" />
    <div class="columns">
      <section class="fzt-panel">
        <h2>法务管理</h2>
        <div class="tools">
          <router-link v-for="item in tools" :key="item.path" :to="item.path">
            <el-icon :size="24"><component :is="item.icon" /></el-icon>
            <div><strong>{{ item.title }}</strong><p class="fzt-sub">{{ item.desc }}</p></div>
          </router-link>
        </div>
        <div class="extra">
          <router-link to="/consultation">法律咨询</router-link>
          <router-link to="/templates">合同模板</router-link>
          <router-link to="/lawyers">找律师</router-link>
        </div>
      </section>
      <section class="fzt-panel" id="company-profile">
        <div class="fzt-heading"><h2>企业资料</h2>
          <el-tag v-if="profile" :type="profile.status === 1 ? 'success' : profile.status === -1 ? 'danger' : 'warning'">
            {{ profile.status === 1 ? '已认证' : profile.status === -1 ? '已驳回' : '待审核' }}
          </el-tag>
        </div>
        <div v-if="profileFailed">资料加载失败 <el-button link type="primary" @click="load">重试</el-button></div>
        <div v-else-if="profile" class="info">
          <strong>{{ profile.enterpriseName }}</strong>
          <div v-for="[key, name] in fields.slice(1)" :key="key"><small>{{ name }}</small>{{ profile[key] || '—' }}</div>
        </div>
        <div v-else-if="!loading" class="fzt-sub">尚未提交企业资料。填写名称与统一社会信用代码后，可提交平台审核。</div>
        <ProfileReviews v-if="profile && !profileFailed" kind="ENTERPRISE"
          :profile-id="profile.id" :revision="profile.revision" :status="profile.status" />
        <el-button v-if="!loading && !profileFailed" type="primary" plain @click="open">{{ profile ? '修改企业资料' : '完善企业资料' }}</el-button>
      </section>
    </div>
    <el-dialog v-model="editing" title="企业资料" width="530px" :close-on-click-modal="false">
      <el-form label-position="top">
        <el-form-item v-for="[key, name, max, required] in fields" :key="key" :label="name" :required="!!required">
          <el-input v-model.trim="form[key]" :maxlength="max" />
        </el-form-item>
      </el-form>
      <p class="fzt-sub">每次提交后，企业资料将重新进入审核流程。</p>
      <template #footer><el-button @click="editing = false">取消</el-button><el-button type="primary" :loading="saving" @click="submit">提交审核</el-button></template>
    </el-dialog>
  </div>
</template>

<script setup>
import ProfileReviews from '../../../../../shared/ProfileReviews.vue'
import { computed, onMounted, ref } from 'vue'
import { ElMessage } from 'element-plus'
import { Refresh } from '@element-plus/icons-vue'
import { useBusinessDay } from '@/composables/useBusinessDay'
import { enterpriseServices, filterServices } from '@/config/services'
import AgendaWeek from '@/views/agenda/AgendaWeek.vue'
import { useUserStore } from '@/store/user'
import { contractApi, userApi } from '@/api'
import ObligationSummary from '../obligations/ObligationSummary.vue'
import EnterpriseDeadlines from './EnterpriseDeadlines.vue'

const user = useUserStore()
const tools = computed(() => filterServices(enterpriseServices, user.userType, user.isLoggedIn, user.permCodes)
  .filter(item => item.path !== '/enterprise'))
const week = ref(null), deadlines = ref(null), plans = ref(null)
const loading = ref(false)
const saving = ref(false)
const editing = ref(false)
const profile = ref(null)
const profileFailed = ref(false)
const form = ref({})
const summary = ref(null)
const summaryFailed = ref(false)
const stats = [
  ['contracts', '合同总数', '/enterprise/contracts'], ['pendingSign', '待签署', '/enterprise/contracts?status=PENDING_SIGN'],
  ['ipTotal', '知识产权', '/enterprise/ip'], ['pending', '待审核事项', '/enterprise/legal-review'],
  ['investments', '投融资记录', '/enterprise/investment'],
]
const fields = [
  ['enterpriseName', '企业名称', 128, true], ['creditCode', '统一社会信用代码', 64, true],
  ['enterpriseScale', '企业规模', 32], ['contactName', '联系人', 64], ['contactPhone', '联系电话', 20],
]

function refresh() {
  return Promise.allSettled([load(), week.value?.load(), deadlines.value?.load(), plans.value?.load()])
}
async function load() {
  if (loading.value) return
  loading.value = true
  const [stats, data] = await Promise.allSettled([contractApi.summary(), userApi.enterprise(user.userInfo.userId)])
  summaryFailed.value = stats.status === 'rejected'
  summary.value = stats.value
  profileFailed.value = data.status === 'rejected'
  profile.value = data.value
  loading.value = false
}
function open() {
  form.value = Object.fromEntries(fields.map(([key]) => [key, profile.value?.[key] || '']))
  editing.value = true
}
async function submit() {
  if (saving.value) return
  if (!form.value.enterpriseName || !form.value.creditCode) return ElMessage.warning('请填写企业名称与统一社会信用代码')
  saving.value = true
  try {
    profile.value = await userApi.submitEnterprise({ ...form.value, revision: profile.value?.revision })
    ElMessage.success('已提交企业资料，等待审核')
    editing.value = false
  } catch { /* Keep edits available. */ }
  finally { saving.value = false }
}
useBusinessDay(() => { deadlines.value?.load(); plans.value?.load() })
onMounted(async () => {
  await load()
  if (window.location.hash === '#company-profile') document.getElementById('company-profile')?.scrollIntoView()
})
</script>

<style scoped>
.workspace { width: min(1200px, calc(100% - 48px)); margin: 30px auto 46px; }
.stats { display: grid; grid-template-columns: repeat(5, 1fr); background: linear-gradient(110deg, #083d37, #086254); color: white; padding: 28px 0; border-radius: 16px; margin-bottom: 22px; }
.stats a { padding: 0 26px; color: #cde4dd; font-size: 14px; }
.stats a + a { border-left: 1px solid #ffffff30; }
.stats a:hover { color: #f5d79d; }
.stats strong { display: block; font-size: 32px; color: white; font-weight: 560; margin-top: 5px; line-height: 1.2; }
.stats a:nth-child(2) strong { color: #f5d79d; }
.columns { display: grid; grid-template-columns: 2fr 1fr; gap: 22px; align-items: start; }
h2 { font-size: 19px; }
.tools { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; margin: 22px 0; }
.tools a { display: flex; gap: 14px; align-items: center; padding: 18px; border: 1px solid var(--line); border-radius: 12px; }
.tools a:hover { border-color: var(--green); background: #f9fcfa; }
.tools strong { color: var(--ink); }
.tools p { margin-top: 4px; }
.extra { display: flex; gap: 20px; border-top: 1px solid var(--line); padding-top: 16px; font-size: 14px; }
.info { font-size: 14px; overflow-wrap: anywhere; }
.info strong { font-size: 17px; }
.info small { display: block; color: var(--muted); margin: 12px 0 3px; }
.columns .el-button { margin-top: 18px; }
@media(max-width: 860px) {
  .columns { grid-template-columns: 1fr; gap: 16px; }
  .stats a { padding: 0 16px; }
}
@media(max-width: 620px) {
  .workspace { width: calc(100% - 28px); margin-top: 18px; }
  .stats { grid-template-columns: repeat(6, minmax(0, 1fr)); gap: 18px 0; padding: 18px 0; }
  .stats a { grid-column: span 2; padding: 0 5px; text-align: center; font-size: 13px; }
  .stats a:nth-child(n + 4) { grid-column: span 3; }
  .stats a:nth-child(4) { border-left: 0; }
  .stats strong { font-size: 25px; overflow-wrap: anywhere; }
  .tools { gap: 10px; }
  .tools a { flex-direction: column; align-items: start; padding: 13px; gap: 8px; }
  .tools p { font-size: 12px; }
}
</style>
