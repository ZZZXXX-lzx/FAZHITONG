<template>
  <div v-if="user.token && user.userInfo?.userId" :key="user.token" class="inbox">
    <div class="fzt-heading">
      <div>
        <h1>消息中心</h1>
        <p v-if="!app.inboxReady">查看业务进展和近期安排</p>
        <p v-else>{{ app.unread }} 条未读消息<span aria-hidden="true"> · </span>今天及已逾期的事项共 {{ app.due }} 项</p>
      </div>
      <div class="fzt-actions">
        <router-link class="el-button" to="/agenda"><el-icon><Calendar /></el-icon>我的日程</router-link>
        <el-button :icon="Refresh" :loading="panel?.loading" @click="refresh">刷新</el-button>
      </div>
    </div>
    <div v-if="desktopSupported" class="desktop-setting">
      <button type="button" class="el-button" :aria-pressed="app.desktop" @click="toggleDesktop">
        {{ app.desktop ? '关闭桌面提醒' : '开启桌面提醒' }}
      </button>
      <span role="status">{{ permissionHint || '仅本标签页后台运行时检查未读或到期数量增加。刷新后关闭，提醒不展示业务内容。' }}</span>
    </div>
    <nav aria-label="消息与提醒">
      <router-link to="/notifications" :aria-current-value="!state.reminders ? 'page' : 'false'" :class="{ active: !state.reminders }">
        <el-icon><Message /></el-icon>站内消息
        <b v-if="app.inboxReady && app.unread">{{ app.unread > 99 ? '99+' : app.unread }}</b>
      </router-link>
      <router-link to="/notifications?tab=reminders" :aria-current-value="state.reminders ? 'page' : 'false'" :class="{ active: state.reminders }">
        <el-icon><AlarmClock /></el-icon>日程提醒
        <i v-if="app.inboxReady && app.due" title="有今天或逾期的事项"></i>
      </router-link>
    </nav>
    <ReminderList v-if="state.reminders" ref="panel" :state="state" :role="user.userType" @move="move" />
    <NoticeList v-else ref="panel" :state="state" :role="user.userType" @move="move" />
  </div>
</template>

<script setup>
import { computed, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { AlarmClock, Calendar, Message, Refresh } from '@element-plus/icons-vue'
import { useUserStore } from '@/store/user'
import { useAppStore } from '@/store/app'
import { inboxState, inboxQuery } from '@/utils/inbox'
import NoticeList from './NoticeList.vue'
import ReminderList from './ReminderList.vue'

const user = useUserStore(), app = useAppStore()
const route = useRoute(), router = useRouter()
const state = computed(() => inboxState(route.query, user.userType))
const panel = ref(null)

const desktopSupported = window.isSecureContext && typeof window.Notification === 'function'
const permissionHint = ref('')
async function toggleDesktop() {
  permissionHint.value = ''
  if (app.desktop) return app.stopDesktop()
  const token = user.token
  try {
    const permission = await Notification.requestPermission()
    if (user.token !== token) return
    if (permission !== 'granted') {
      permissionHint.value = '浏览器未授权，请在站点设置中允许通知。'
      return
    }
    app.desktop = true
    app.refreshInbox()
  } catch { permissionHint.value = '此浏览器暂不支持桌面通知。' }
}

function refresh() {
  panel.value?.load()
}

function move(patch, page = 1) {
  const query = inboxQuery({ ...state.value, ...patch }, page)
  if (router.resolve({ query }).fullPath === route.fullPath) return refresh()
  router.replace({ query })
}
</script>

<style scoped>
.desktop-setting { display:flex; align-items:center; flex-wrap:wrap; gap:10px; font-size:13px; color:var(--muted); margin-bottom:16px; }
.inbox { width: min(1040px, calc(100% - 48px)); margin: 30px auto 64px; }
.fzt-actions a { gap: 6px; color: var(--green); }
nav { border-bottom: 1px solid var(--line); display: flex; gap: 28px; margin-bottom: 20px; }
nav a { display: flex; align-items: center; gap: 8px; padding: 10px 3px 13px; position: relative; font-size: 16px; font-weight: 520; color: #516764; }
nav .el-icon { font-size: 19px; }
nav a.active { color: var(--green); font-weight: 650; }
nav a.active::after { content: ''; position: absolute; bottom: -1px; inset-inline: 0; height: 3px; background: var(--green); border-radius: 3px; }
nav b { font-size: 12px; background: var(--green); color: white; border-radius: 12px; padding: 0 7px; }
nav i:not(.el-icon) { background: #b47212; width: 7px; height: 7px; border-radius: 50%; }
@media (max-width: 700px) {
  .inbox { width: calc(100% - 28px); margin-top: 18px; }
  nav { gap: 12px; justify-content: space-around; margin-bottom: 14px; }
  nav a { font-size: 15px; gap: 5px; }
  .fzt-heading { margin-bottom: 10px; gap: 12px; }
  .fzt-heading p { font-size: 13px; }
}
</style>
