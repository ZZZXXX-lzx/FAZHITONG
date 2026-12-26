<template>
  <div class="dashboard">
    <div class="fzt-heading">
      <div><h1>运营概览</h1><p>{{ updated ? '上次刷新 ' + updated : '查看平台用户、资料审核与服务进展' }}</p></div>
      <el-button :icon="Refresh" :loading="loading" @click="load">刷新数据</el-button>
    </div>
    <el-alert v-if="failed" title="部分数据暂时无法加载，请稍后刷新。缺失的数字以横线显示。" type="warning" show-icon :closable="false" />
    <div class="metrics">
      <router-link v-for="[name, count, icon, path] in metrics" :key="name" :to="path" class="metric">
        <div><span>{{ name }}</span><strong>{{ count ?? '—' }}</strong></div>
        <el-icon :size="23"><component :is="icon" /></el-icon>
      </router-link>
    </div>
    <div class="panels">
      <section class="fzt-panel">
        <div class="title"><h2>待处理事项</h2><el-tag v-if="pending != null" type="warning" effect="light">{{ pending }} 项</el-tag></div>
        <router-link v-for="[name, count, icon, path] in tasks" :key="name" class="task" :to="path">
          <el-icon :size="19"><component :is="icon" /></el-icon>
          <span>{{ name }}</span><b>{{ count ?? '—' }}</b>
          <el-icon><ArrowRight /></el-icon>
        </router-link>
      </section>
      <section class="fzt-panel">
        <div class="title"><h2>账号构成</h2><router-link to="/users">用户管理 ›</router-link></div>
        <div class="distribution" v-if="stats?.totalUsers">
          <div class="ring" :style="{ background: chart }" aria-hidden="true"><div><b>{{ stats.totalUsers }}</b>账号总数</div></div>
          <div class="legend">
            <router-link v-for="[label, count, color, type] in roles" :key="label" :to="{ path: '/users', query: { type } }">
              <i :style="{ backgroundColor: color }"></i><span>{{ label }}</span>
              <strong>{{ count }}</strong><small>{{ (100 * count / stats.totalUsers).toFixed(1) }}%</small>
            </router-link>
          </div>
        </div>
        <p v-else class="empty">{{ stats ? '暂无账号' : '暂无可用数据' }}</p>
      </section>
      <section class="fzt-panel">
        <div class="title"><h2>认证进展</h2></div>
        <div class="progress" v-for="[label, info] in certifications" :key="label">
          <div><strong>{{ label }}</strong><span>共 {{ info?.total ?? '—' }} 份</span></div>
          <div class="track" v-if="info?.total" :aria-label="label + '审核状态'">
            <i :style="{ width: 100 * info.certified / info.total + '%' }"></i>
            <i :style="{ width: 100 * info.pending / info.total + '%' }"></i>
          </div>
          <div class="track" v-else></div>
          <p>已认证 {{ info?.certified ?? '—' }}　 待审核 {{ info?.pending ?? '—' }}　 已驳回 {{ info ? info.total - info.certified - info.pending : '—' }}</p>
        </div>
      </section>
      <section class="fzt-panel">
        <div class="title"><h2>近期操作</h2><router-link to="/system/logs">查看日志 ›</router-link></div>
        <div class="event" v-for="item in events" :key="item.id">
          <span>{{ item.action }}</span><small>{{ item.username }} · {{ item.createTime?.slice(5,16).replace('T',' ') }}</small>
        </div>
        <p v-if="!events?.length" class="empty">{{ events ? '尚无操作记录' : '日志暂时不可用' }}</p>
      </section>
    </div>
  </div>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue'
import { ArrowRight, Briefcase, FirstAidKit, User, ChatLineSquare, OfficeBuilding, Refresh, Tickets } from '@element-plus/icons-vue'
import { userApi, operationLogApi, feedbackApi, legalAidApi } from '@/api'

const stats = ref(null)
const events = ref(null)
const feedback = ref(null)
const aid = ref(null)
const loading = ref(false)
const failed = ref(false)
const updated = ref('')
const metrics = computed(() => [
  ['账号总数', stats.value?.totalUsers, User, '/users'],
  ['已认证律师', stats.value?.lawyerInfo?.certified, Briefcase, '/lawyers?status=1'],
  ['已认证企业', stats.value?.enterpriseInfo?.certified, OfficeBuilding, '/enterprises?status=1'],
  ['待处理事项', pending.value, Tickets, tasks.value.find(task => task[1] > 0)?.[3] || '/system/logs'],
])
const tasks = computed(() => [
  ['律师资料审核', stats.value?.lawyerInfo?.pending, Briefcase, '/lawyers?status=0'],
  ['企业资料审核', stats.value?.enterpriseInfo?.pending, OfficeBuilding, '/enterprises?status=0'],
  ['法律援助申请', aid.value, FirstAidKit, '/system/legal-aid?status=0'],
  ['用户反馈', feedback.value, ChatLineSquare, '/system/feedback?status=0'],
])
const pending = computed(() => tasks.value.every(task => Number.isInteger(task[1]))
  ? tasks.value.reduce((count, item) => count + item[1], 0) : null)
const certifications = computed(() => [['律师资料', stats.value?.lawyerInfo], ['企业资料', stats.value?.enterpriseInfo]])
const roles = computed(() => {
  const data = stats.value
  if (!data) return []
  return [
    ['个人', data.totalUsers - data.lawyers - data.enterprises - data.adminUsers, '#0c7767', 'USER'],
    ['律师', data.lawyers, '#d4a35e', 'LAWYER'],
    ['企业', data.enterprises, '#5996a8', 'ENTERPRISE'],
    ['管理员', data.adminUsers, '#8894b0', 'ADMIN'],
  ]
})
const chart = computed(() => {
  let angle = 0
  return 'conic-gradient(' + roles.value.map(([, count, color]) => {
    const start = angle
    angle += 360 * count / stats.value.totalUsers
    return color + ' ' + start + 'deg ' + angle + 'deg'
  }).join(',') + ')'
})

async function load() {
  if (loading.value) return
  loading.value = true
  const params = { page: 1, size: 1, status: 0 }
  const results = await Promise.allSettled([
    userApi.dashboardStats(), operationLogApi.list({ page: 1, size: 4 }),
    feedbackApi.list(params), legalAidApi.list(params),
  ])
  failed.value = results.some(r => r.status === 'rejected')
  stats.value = results[0].value
  events.value = results[1].value?.list
  feedback.value = results[2].value?.total
  aid.value = results[3].value?.total
  updated.value = new Date().toLocaleString('zh-CN', { hour12: false })
  loading.value = false
}
onMounted(load)
</script>

<style scoped>
.metrics { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 18px; margin: 20px 0; }
.metric { display: flex; align-items: center; justify-content: space-between; padding: 20px 23px; background: #fff; border: 1px solid var(--line); border-radius: 14px; font-size: 14px; color: var(--muted); }
.metric strong { display: block; font-size: 32px; margin-top: 8px; line-height: 1.2; color: var(--ink); }
.metric i { padding: 11px; height: 46px; width: 46px; border-radius: 14px; background: #e6f4ef; color: #0a7967; }
.metric:first-child { background: var(--deep); border-color: var(--deep); color: #c3dfd8; }
.metric:first-child strong { color: white; }
.metric:first-child i { background: #ffffff1a; color: #fff; }
.metric:nth-child(3) i { background: #e6f0f7; color: #41718d; }
.metric:last-child i { background: #faf0e2; color: #b57828; }
.metric:hover { border-color: #628d83; }
.panels { display: grid; grid-template-columns: minmax(0,1fr) minmax(0,1.08fr); gap: 20px; }
.title, .progress > div, .task, .event { display: flex; align-items: center; justify-content: space-between; font-size: 14px; gap: 12px; }
.title { margin-bottom: 18px; }
.title h2 { font-size: 18px; }
.task { padding: 13px 0; color: var(--ink); }
.task:hover { color: var(--green); }
.task i { color: #668780; }
.task + .task, .event + .event { border-top: 1px solid var(--line); }
.task span { flex: 1; }
.task b { font-size: 16px; }
.distribution { display: flex; gap: 8%; align-items: center; min-height: 204px; }
.ring { width: min(44%, 184px); aspect-ratio: 1; display: grid; place-items: center; border-radius: 50%; }
.ring div { width: 74%; aspect-ratio: 1; background: #fff; border-radius: 50%; display: flex; flex-direction: column; align-items: center; justify-content: center; color: var(--muted); font-size: 13px; }
.ring b { color: var(--ink); font-size: 28px; }
.legend { flex: 1; }
.legend a { display: flex; gap: 10px; align-items: center; padding: 8px 0; color: var(--ink); font-size: 14px; }
.legend a:hover { color: var(--green); }
.legend i { width: 9px; height: 9px; border-radius: 50%; }
.legend span { flex: 1; }
.legend small { width: 50px; text-align: right; color: var(--muted); }
.progress + .progress { margin-top: 22px; }
.progress span, .event small, .progress p { color: var(--muted); font-size: 13px; }
.progress .track { justify-content: start; gap: 0; height: 10px; border-radius: 9px; background: #e4e9ed; overflow: hidden; margin: 10px 0; }
.track i { height: 100%; background: #178472; }
.track i + i { background: #dab476; }
.event { padding: 10px 0; overflow-wrap: anywhere; }
.event small { flex-shrink: 0; max-width: 48%; }
.empty { text-align: center; margin-top: 58px; color: var(--muted); font-size: 14px; }
@media(max-width: 1150px) {
  .metrics { gap: 10px; }
  .metric { padding: 18px 15px; }
  .distribution { gap: 5%; }
}
@media(max-width: 850px), (min-width: 981px) and (max-width: 1090px) {
  .panels { grid-template-columns: 1fr; gap: 14px; }
  .metrics { grid-template-columns: 1fr 1fr; }
  .distribution { justify-content: space-around; }
  .empty { margin: 20px 0; }
}
@media(max-width: 490px) {
  .metric { font-size: 13px; }
  .metric strong { font-size: 25px; }
  .metric i { width: 36px; height: 36px; padding: 8px; border-radius: 10px; }
  .distribution { min-height: 155px; }
  .ring { width: 40%; }
  .ring b { font-size: 22px; }
  .legend a { gap: 6px; font-size: 13px; }
}
</style>
