<template>
  <el-config-provider :locale="zhCn">
    <PageNotice />
    <router-view :key="$route.name === 'Register' ? 'register' : 'main'" />
    <aside v-if="showUpdate" class="version-note" role="status">
      <span>法智通 {{ app.config.client_version }} 已发布。请刷新网页或向管理员获取新版安装包。</span>
      <button v-if="canDownload" @click="download">下载更新</button>
      <button @click="dismissed = true">知道了</button>
    </aside>
  </el-config-provider>
</template>

<script setup>
import { computed, ref } from 'vue'
import PageNotice from '../../shared/PageNotice.vue'
import zhCn from 'element-plus/es/locale/lang/zh-cn'
import { useAppStore } from '@/store/app'
import { newerVersion } from '@/utils/clients'
import { version } from '../package.json'

const app = useAppStore()
const dismissed = ref(false)
const mobile = import.meta.env.MODE === 'mobile'
const desktop = location.protocol === 'fzt:'
const canDownload = desktop || (mobile && location.protocol === 'https:')
async function download() {
  const next = app.config.client_version
  if (!newerVersion(next, version)) return
  if (desktop) return window.open('fzt-update://package/' + next, '_blank')
  try {
    const base = import.meta.env.VITE_API_BASE === 'setup' ? localStorage.getItem('nativeGateway') : import.meta.env.VITE_API_BASE
    const target = new URL('/downloads/' + next + '/android.apk', base)
    if (target.protocol !== 'https:') throw Error()
    const { Browser } = await import('@capacitor/browser')
    await Browser.open({url:target.href})
  } catch { window.alert('无法打开下载页，请联系管理员获取安装包。') }
}
const showUpdate = computed(() => !dismissed.value && newerVersion(app.config.client_version, version))
</script>

<style scoped>
.version-note {
  position: fixed; top: calc(12px + env(safe-area-inset-top)); left: 50%; transform: translateX(-50%);
  display: flex; flex-wrap: wrap; align-items: center; gap: 10px; width: min(92vw, 460px); box-sizing: border-box;
  background: #124c44; color: white; border-radius: 14px; padding: 12px 16px;
  font: 14px/1.55 system-ui; z-index: 2010; box-shadow: 0 8px 30px #14383126;
}
.version-note span { flex: 1 1 180px }
.version-note button { flex: none; background: #e4f5ee; border: none; color: #07594f; padding: 10px; border-radius: 9px; cursor: pointer }
</style>
