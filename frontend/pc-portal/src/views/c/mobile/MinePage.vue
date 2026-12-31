<template>
  <div class="mine-page">
    <div class="mine-profile">
      <template v-if="userStore.isLoggedIn">
        <el-avatar :size="56">{{ userStore.userInfo.nickname?.[0] }}</el-avatar>
        <div class="mine-info">
          <div class="mine-name">{{ userStore.userInfo.nickname }}</div>
          <div class="mine-type">{{ typeLabel }}</div>
        </div>
      </template>
      <template v-else>
        <el-avatar :size="56">客</el-avatar>
        <div class="mine-info">
          <div class="mine-name">未登录</div>
          <el-button type="primary" size="small" @click="$router.push('/login')">登录 / 注册</el-button>
        </div>
      </template>
    </div>

    <AgendaWeek v-if="userStore.isLoggedIn" :key="userStore.token" />
    <div class="mine-menu">
      <div class="mine-group-title">常用功能</div>
      <router-link to="/agenda" class="mine-cell">
        <el-icon class="mc-icon"><Calendar /></el-icon>
        <span class="mc-label">我的日程</span>
        <el-icon class="mc-arrow"><ArrowRight /></el-icon>
      </router-link>
      <router-link to="/research" class="mine-cell">
        <el-icon class="mc-icon"><Folder /></el-icon>
        <span class="mc-label">研究资料夹</span>
        <el-icon class="mc-arrow"><ArrowRight /></el-icon>
      </router-link>
      <router-link to="/entrustments" class="mine-cell">
        <el-icon class="mc-icon"><Folder /></el-icon>
        <span class="mc-label">我的委托</span>
        <el-icon class="mc-arrow"><ArrowRight /></el-icon>
      </router-link>
      <router-link class="mine-cell" to="/notifications">
        <el-icon class="mc-icon"><Bell /></el-icon>
        <span class="mc-label">消息中心</span>
        <span v-if="app.inboxReady && app.unread" class="fzt-sub">{{ app.unread }} 条未读</span>
        <el-icon class="mc-arrow"><ArrowRight /></el-icon>
      </router-link>
      <router-link class="mine-cell" to="/feedback">
        <el-icon class="mc-icon" style="color:#0e9f6e"><EditPen /></el-icon>
        <span class="mc-label">意见反馈</span>
        <el-icon class="mc-arrow"><ArrowRight /></el-icon>
      </router-link>
      <div v-if="userStore.isLoggedIn && userStore.userType === 'LAWYER'" class="mine-group-title" style="margin-top:16px">律师服务</div>
      <router-link v-if="userStore.isLoggedIn && userStore.userType === 'LAWYER'" class="mine-cell" to="/lawyer">
        <el-icon class="mc-icon" style="color:var(--green)"><EditPen /></el-icon>
        <span class="mc-label">律师工作台</span>
        <el-icon class="mc-arrow"><ArrowRight /></el-icon>
      </router-link>
      <router-link v-if="userStore.isLoggedIn && userStore.userType === 'LAWYER'" class="mine-cell" to="/lawyer/cases">
        <el-icon class="mc-icon" style="color:#0d9488"><Folder /></el-icon>
        <span class="mc-label">案件管理</span>
        <el-icon class="mc-arrow"><ArrowRight /></el-icon>
      </router-link>
      <div v-if="userStore.isLoggedIn && userStore.userType === 'ENTERPRISE'" class="mine-group-title" style="margin-top:16px">企业服务</div>
      <router-link v-if="userStore.isLoggedIn && userStore.userType === 'ENTERPRISE'" class="mine-cell" to="/enterprise">
        <el-icon class="mc-icon" style="color:#2563eb"><OfficeBuilding /></el-icon>
        <span class="mc-label">企业工作台</span>
        <el-icon class="mc-arrow"><ArrowRight /></el-icon>
      </router-link>
    </div>

    <DeviceOptions v-if="native" />
    <el-button
      v-if="userStore.isLoggedIn"
      type="danger"
      plain
      style="width:100%;margin-top:24px"
      @click="handleLogout"
    >退出登录</el-button>
  </div>
</template>

<script setup>
import { useAppStore } from '@/store/app'
import { computed, defineAsyncComponent } from 'vue'
const native = import.meta.env.MODE === 'mobile'
const DeviceOptions = defineAsyncComponent(() => import('./DeviceOptions.vue'))
import { useRouter } from 'vue-router'
import AgendaWeek from '@/views/agenda/AgendaWeek.vue'
import { useUserStore } from '@/store/user'
import { Bell, Calendar, EditPen, ArrowRight, Folder, OfficeBuilding } from '@element-plus/icons-vue'

const router = useRouter()
const userStore = useUserStore()
const app = useAppStore()

const typeLabel = computed(() => {
  const t = userStore.userType
  if (t === 'LAWYER') return '律师账号'
  if (t === 'ENTERPRISE') return '企业账号'
  if (t === 'ADMIN') return '管理员'
  return '普通用户'
})

function handleLogout() {
  userStore.logout()
  router.replace('/')
}
</script>

<style scoped>
.mine-page {
  max-width: 800px; margin: auto; padding: 24px 16px;
}
.mine-profile {
  display: flex;
  align-items: center;
  gap: 16px;
  background: linear-gradient(135deg, var(--deep), var(--green));
  border-radius: 14px;
  padding: 20px 16px;
  color: #fff;
  margin-bottom: 16px;
}
.mine-info { min-width: 0; overflow-wrap: anywhere; display: flex; flex-direction: column; gap: 8px; }
.mine-name { font-size: 18px; font-weight: 700; }
.mine-type { font-size: 13px; opacity: .9; }
.mine-menu {
  background: #fff;
  border-radius: 12px;
  overflow: hidden;
}
.mine-group-title {
  padding: 14px 16px 6px;
  font-size: 13px;
  color: #909399;
}
.mine-cell {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 14px 16px;
  border-bottom: 1px solid #f0f2f5;
  cursor: pointer;
}
.mine-cell:last-child { border-bottom: none; }
.mine-cell:active { background: #f5f7fa; }
.mc-icon { font-size: 20px; }
.mc-label { flex: 1; font-size: 15px; color: #303133; }
.mc-arrow { font-size: 14px; color: #c0c4cc; }
</style>
