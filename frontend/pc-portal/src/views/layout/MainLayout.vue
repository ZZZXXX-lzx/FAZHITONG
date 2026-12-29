<template>
  <div class="shell">
    <a class="skip" href="#main">跳转到主要内容</a>
    <header>
      <div class="bar frame">
        <router-link class="brand" to="/" :aria-label="app.platformName + '首页'">
          <img src="/favicon.svg" alt="" width="38" height="38" />
          <strong>{{ app.brandName }}</strong>
        </router-link>
        <nav class="desktop" aria-label="主导航">
          <router-link v-for="[to, name] in pages" :key="to" :to="to" :active-class="to === '/' ? 'home-link' : 'router-link-active'">{{ name }}</router-link>
        </nav>
        <div v-if="user.isLoggedIn" class="account">
          <router-link v-if="workspace" :to="workspace.path" class="workspace-shortcut">{{ workspace.title }}</router-link>
          <router-link :to="inboxLink" aria-label="消息中心" :title="inboxTitle" class="alerts">
            <el-badge :value="app.unread" :hidden="!app.inboxReady || !(app.unread || app.due)" :is-dot="!app.unread" :type="app.unread ? 'danger' : 'warning'" :max="99">
              <el-icon :size="21"><Bell /></el-icon>
            </el-badge>
          </router-link>
          <el-dropdown ref="accountMenu" trigger="click" @command="openItem">
            <button type="button" class="user-button" aria-label="账户菜单">
              <el-avatar :size="34">{{ user.userInfo.nickname?.[0] || '我' }}</el-avatar>
              <span>{{ user.userInfo.nickname || '我的' }}</span>
              <el-icon><ArrowDown /></el-icon>
            </button>
            <template #dropdown>
              <el-dropdown-menu>
                <el-dropdown-item v-for="item in accountLinks" :key="item.path" :command="item.path" class="account-entry">
                  <router-link :to="item.path" tabindex="-1" @click.stop="closeItem(item, $event)">{{ item.title }}</router-link>
                </el-dropdown-item>
                <el-dropdown-item divided command="logout">退出登录</el-dropdown-item>
              </el-dropdown-menu>
            </template>
          </el-dropdown>
        </div>
        <div v-else class="account">
          <router-link :to="authLink('/login')">登录</router-link>
          <router-link class="join" :to="authLink('/register')">免费注册</router-link>
        </div>
      </div>
    </header>
    <main id="main" tabindex="-1">
      <router-view />
    </main>
    <footer>
      <div class="frame">
        <span>© {{ new Date().getFullYear() }} {{ app.platformName }}</span>
        <span v-if="app.servicePhone">客服热线 {{ app.servicePhone }}</span>
        <router-link to="/feedback">意见反馈</router-link>
      </div>
    </footer>
    <nav class="bottom" aria-label="移动端导航">
      <router-link v-for="[to, name, icon] in mobile" :key="to" :to="to" :active-class="to === '/' ? 'home-link' : 'router-link-active'">
        <el-icon :size="21"><component :is="icon" /></el-icon>{{ name }}
      </router-link>
    </nav>
  </div>
</template>

<script setup>
import { computed, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import { useRoute, useRouter } from 'vue-router'
import { useUserStore } from '@/store/user'
import { useAppStore } from '@/store/app'
import { Bell, ArrowDown, House, ChatDotRound, Grid, User } from '@element-plus/icons-vue'

const route = useRoute()
const router = useRouter()
const user = useUserStore()
const app = useAppStore()
const pages = [
  ['/', '首页'], ['/consultation', '法律咨询'], ['/cases', '案例检索'],
  ['/regulations', '法律法规'], ['/documents', '文书中心'], ['/services', '全部服务'],
]
const mobile = [
  ['/', '首页', House], ['/services', '服务', Grid], ['/consultation', '咨询', ChatDotRound], ['/mine', '我的', User],
]
const workspace = computed(() => ({
  LAWYER: { title: '律师工作台', path: '/lawyer' },
  ENTERPRISE: { title: '企业工作台', path: '/enterprise' },
})[user.userType])

function authLink(path) {
  return route.path === '/' ? path : { path, query: { redirect: route.fullPath } }
}

const accountMenu = ref()
const accountLinks = computed(() => [
  { path: '/mine', title: '个人中心' },
  { path: '/agenda', title: '我的日程' },
  { path: '/research', title: '研究资料夹' },
  ...(workspace.value ? [workspace.value] : []),
  { path: '/feedback', title: '意见反馈' },
])

function showCurrentPage(item) {
  if (route.fullPath !== item.path) return
  window.scrollTo({ top: 0 })
  ElMessage.info({ message: '当前已在' + item.title, grouping: true })
}

// Pointer activation follows a real link. Keep the dropdown's roving keyboard focus on the menu item.
function closeItem(item, event) {
  accountMenu.value?.handleClose()
  if (!event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey) showCurrentPage(item)
}

function openItem(key) {
  if (key === 'logout') {
    user.logout()
    return router.replace('/')
  }
  const item = accountLinks.value.find(link => link.path === key)
  if (!item) return
  if (route.fullPath === key) return showCurrentPage(item)
  return router.push(key)
}

const inboxLink = computed(() => app.inboxReady && !app.unread && app.due
  ? { name: 'Notifications', query: { tab: 'reminders' } } : '/notifications')
const inboxTitle = computed(() => app.inboxReady
  ? '未读消息 ' + app.unread + ' 条，今日及逾期提醒 ' + app.due + ' 项'
  : '消息中心')

watch(() => user.token, (token, previous, onCleanup) => {
  app.resetInbox()
  if (!token || !user.userInfo.userId) return
  const refresh = () => { if ((!document.hidden || app.desktop) && user.token === token) app.refreshInbox() }
  const timer = window.setInterval(refresh, 60000)
  document.addEventListener('visibilitychange', refresh)
  window.addEventListener('pageshow', refresh)
  onCleanup(() => {
    clearInterval(timer)
    document.removeEventListener('visibilitychange', refresh)
    window.removeEventListener('pageshow', refresh)
    app.resetInbox()
  })
  refresh()
}, { immediate: true })
</script>

<style scoped>
.shell { min-height: 100dvh; display: flex; flex-direction: column; }
.skip { position: fixed; top: -80px; z-index: 201; padding: 10px; background: white; }
.skip:focus { top: 0; }
.frame { width: min(1200px, calc(100% - 80px)); margin: auto; display: flex; align-items: center; }
header { background: #fff; border-bottom: 1px solid var(--line); position: sticky; top: 0; z-index: 101; }
.bar { height: 76px; gap: clamp(24px, 5vw, 88px); white-space: nowrap; }
.brand { display: flex; align-items: center; gap: 10px; color: var(--deep); font-size: 25px; letter-spacing: .07em; min-width: 0; }
.brand strong { font-family: var(--serif); font-weight: 900; overflow: hidden; text-overflow: ellipsis; }
.desktop { display: flex; height: 100%; gap: clamp(16px, 2.5vw, 38px); }
.desktop a { position: relative; display: flex; align-items: center; color: #3b4b49; font-weight: 500; }
.desktop a:is(.router-link-active, .router-link-exact-active), .desktop a:hover { color: var(--green); }
.desktop a:is(.router-link-active, .router-link-exact-active) { font-weight: 650; }
.desktop a:is(.router-link-active, .router-link-exact-active)::after { content: ''; position: absolute; bottom: 0; height: 3px; width: 28px; left: calc(50% - 14px); background: var(--green); border-radius: 4px; }
.account, .user-button { display: flex; align-items: center; gap: 22px; }
.account { margin-left: auto; font-size: 14px; font-weight: 500; }
.account .join { padding: 9px 21px; background: var(--green); color: white; border-radius: 8px; }
.join:hover { background: var(--deep); }
.alerts { display: flex; font-size: 0; color: var(--ink); }
.user-button { border: 0; background: none; color: var(--ink); padding: 0; gap: 7px; }
/* The menu item is rendered in Element Plus' teleported dropdown. */
:global(.el-dropdown-menu .account-entry.el-dropdown-menu__item) { padding: 0; }
.account-entry a { display: block; width: 100%; min-width: 116px; padding: 0 16px; color: inherit; line-height: 36px; }
.account-entry a[aria-current="page"] { color: var(--green); font-weight: 600; }
.user-button > span:not(.el-avatar) { max-width: 88px; overflow: hidden; text-overflow: ellipsis; }
main { flex: 1; width: 100%; min-width: 0; }
main:focus { outline: none; }
footer { border-top: 1px solid var(--line); background: #fff; padding: 22px 0; font-size: 13px; color: var(--muted); }
footer .frame { gap: 25px; flex-wrap: wrap; }
footer a { margin-left: auto; }
.bottom { display: none; }
@media(max-width: 1100px) {
  .bar { gap: 24px; }
  .frame { width: calc(100% - 44px); }
  .account { gap: 14px; }
  .user-button > span:not(.el-avatar) { display: none; }
  .desktop { gap: 18px; font-size: 14px; }
}
@media(max-width: 910px) {
  :global(html:has(.shell > .bottom)) {
    scroll-padding-top: calc(72px + env(safe-area-inset-top));
    scroll-padding-bottom: calc(72px + env(safe-area-inset-bottom));
  }
  .desktop, footer { display: none; }
  .shell { padding-bottom: calc(64px + env(safe-area-inset-bottom)); }
  .bar { width: calc(100% - 32px); height: calc(60px + env(safe-area-inset-top)); padding-top: env(safe-area-inset-top); gap: 10px; }
  .brand { gap: 7px; font-size: 22px; }
  .brand img { width: 33px; height: 33px; }
  .account .join { padding: 7px 13px; }
  .bottom { display: flex; position: fixed; inset: auto 0 0; z-index: 100; background: white; border-top: 1px solid var(--line); padding-bottom: env(safe-area-inset-bottom); }
  .bottom a { flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: center; padding: 9px 0 7px; color: var(--muted); gap: 3px; font-size: 12px; }
  .bottom a:is(.router-link-active, .router-link-exact-active) { color: var(--green); font-weight: bold; }
}
@media(max-width: 910px), (pointer: coarse) {
  .account-entry a { line-height: 44px; }
}
@media(max-width: 365px) { .account > .workspace-shortcut { display: none; } }
</style>
