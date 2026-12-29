<template>
  <el-config-provider :locale="zhCn">
    <PageNotice />
    <router-view v-if="route.name === 'Login'" />
    <div v-else-if="route.name" class="admin">
      <button v-if="expanded" class="veil" aria-label="收起导航" @click="expanded = false"></button>
      <aside ref="sidebar" :class="{ expanded }" id="sidebar">
        <router-link class="logo" to="/" @click="expanded = false"><img src="/favicon.svg" alt="" width="36" height="36" />法智通<small>管理端</small></router-link>
        <nav aria-label="管理导航" @click="expanded = false">
          <section v-for="group in groups" :key="group.label">
            <h2>{{ group.label }}</h2>
            <router-link v-for="[path, name, icon] in group.links" :key="path" :to="path">
              <el-icon :size="18"><component :is="icon" /></el-icon>{{ name }}
            </router-link>
          </section>
        </nav>
      </aside>
      <div class="container" :inert="expanded">
        <header>
          <button ref="toggle" class="toggle" :aria-expanded="expanded" aria-controls="sidebar" aria-label="展开导航" @click="expanded = !expanded"><el-icon :size="22"><Menu /></el-icon></button>
          <span class="crumb">管理后台 <el-icon><ArrowRight /></el-icon></span>
          <strong>{{ route.meta.title }}</strong>
          <div class="user">
            <el-avatar :size="33">{{ account.userInfo.nickname?.[0] || '管' }}</el-avatar>
            <span>{{ account.userInfo.nickname || '管理员' }}</span>
            <el-button text :icon="SwitchButton" @click="logout">退出登录</el-button>
          </div>
        </header>
        <main><router-view :key="route.name" /></main>
      </div>
    </div>
  </el-config-provider>
</template>

<script setup>
import PageNotice from '../../shared/PageNotice.vue'
import { ref, watch } from 'vue'
import { useCompact } from '../../shared/useCompact.js'
import { useRoute, useRouter } from 'vue-router'
import zhCn from 'element-plus/es/locale/lang/zh-cn'
import { Menu, SwitchButton, ArrowRight, DataBoard, User, Briefcase, OfficeBuilding, Document, Reading, Collection,
  Money, Setting, UserFilled, Tickets, ChatLineSquare, FirstAidKit } from '@element-plus/icons-vue'
import { useAdminStore } from '@/store/admin'

const route = useRoute()
const router = useRouter()
const account = useAdminStore()
const compact = useCompact()
const expanded = ref(false)
const toggle = ref(null)
const sidebar = ref(null)

watch([compact, () => route.fullPath], () => { expanded.value = false })
watch(expanded, (open, previous, cleanup) => {
  if (!open) {
    if (compact.value) toggle.value?.focus({ preventScroll: true })
    return
  }
  // WebKit does not focus buttons on a pointer click. Move focus into the drawer.
  const active = sidebar.value?.querySelector('nav a[aria-current="page"]')
  const first = sidebar.value?.querySelector('nav a')
  const link = active || first
  link?.focus()
  link?.scrollIntoView({ block: 'nearest' })
  function close(event) {
    if (event.key === 'Escape') expanded.value = false
  }
  window.addEventListener('keydown', close)
  cleanup(() => window.removeEventListener('keydown', close))
}, { flush: 'post' })

const groups = [
  { label: '工作台', links: [['/', '数据看板', DataBoard], ['/users', '用户管理', User], ['/lawyers', '律师审核', Briefcase],
    ['/enterprises', '企业审核', OfficeBuilding]] },
  { label: '内容与服务', links: [['/content', '内容管理', Document], ['/knowledge-manage', '知识库管理', Reading],
    ['/regulation-manage', '法规管理', Collection], ['/system/legal-aid', '法律援助审核', FirstAidKit],
    ['/system/feedback', '反馈管理', ChatLineSquare], ['/finance', '财务管理', Money]] },
  { label: '系统', links: [['/system/roles', '角色权限', UserFilled], ['/system/config', '系统配置', Setting],
    ['/system/logs', '操作日志', Tickets]] },
]
function logout() {
  account.logout()
  router.replace('/login')
}
</script>

<style scoped>
.admin { min-height: 100dvh; --aside: 218px; }
aside { position: fixed; width: var(--aside); inset: 0 auto 0 0; background: #073832; z-index: 111; overflow-y: auto; padding: 0 16px 26px; }
.logo { display: flex; white-space: nowrap; gap: 7px; color: #fff; font: 700 22px var(--serif); letter-spacing: .05em; align-items: center; padding: 17px 2px; border-bottom: 1px solid #ffffff1c; }
.logo small { color: #eed7a9; background: #ffffff12; font: 12px var(--el-font-family); padding: 4px 6px; border-radius: 5px; }
nav h2 { margin: 22px 12px 8px; font-size: 12px; color: #94b7b1; font-weight: 500; letter-spacing: .06em; }
nav a { display: flex; gap: 12px; padding: 10px 14px; border-radius: 8px; align-items: center; color: #d8e8e5; font-size: 14px; margin-top: 2px; }
nav a:hover { background: #ffffff10; }
aside a:focus-visible { outline: 2px solid #efd097; outline-offset: 2px; }
nav a.router-link-exact-active { background: #186055; font-weight: 600; color: #fff; }
nav a.router-link-exact-active i { color: #efd097; }
.container { margin-left: var(--aside); }
header, .user, .crumb { display: flex; align-items: center; gap: 10px; }
header { height: 69px; background: #fff; border-bottom: 1px solid var(--line); padding: 0 32px; font-size: 14px; }
.crumb { color: var(--muted); }
.user { margin-left: auto; }
.user > span:not(.el-avatar) { max-width: 168px; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
main { max-width: 1550px; padding: 27px 32px; margin: auto; }
main :deep(h2) { font-size: 22px; }
main :deep(.el-card) { box-shadow: none; }
main :deep(.el-pagination) { margin-top: 18px; }
.veil, .toggle { display: none; border: 0; padding: 0; background: none; color: var(--green); }
@media(max-width: 980px) {
  .container { margin-left: 0; }
  aside { display: none; }
  aside.expanded { display: block; }
  .veil { position: fixed; inset: 0; background: #102d2a70; display: block; z-index: 110; }
  .toggle { display: flex; }
  header { height: 58px; padding: 0 15px; }
  main { padding: 20px 14px; }
  main :deep(h2) { font-size: 19px; }
}
@media(max-width: 620px) {
  .crumb, .user > span:not(.el-avatar) { display: none; }
  .user { gap: 4px; }
  main :deep(.el-card__body > div[style*="flex"]) { flex-wrap: wrap; }
}
</style>
