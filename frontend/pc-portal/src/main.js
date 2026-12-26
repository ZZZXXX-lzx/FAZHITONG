import { createApp } from 'vue'
import { createPinia } from 'pinia'
import 'element-plus/theme-chalk/base.css'
import 'element-plus/theme-chalk/el-message.css'
import 'element-plus/theme-chalk/el-message-box.css'
import 'element-plus/theme-chalk/el-overlay.css'
import 'element-plus/theme-chalk/el-loading.css'
import '../../shared/theme.css'
import App from './App.vue'
import router from './router'

const pinia = createPinia()
// In development an eager stylesheet avoids dependency reloads on first navigation.
if (import.meta.env.DEV) await import('element-plus/dist/index.css')

const app = createApp(App)
app.use(pinia)
app.use(router)

// 应用启动时同步一次用户可见服务模块权限，反映后台角色权限调整
import { useUserStore } from '@/store/user'
useUserStore(pinia).loadPerms()

// 应用启动时加载全局系统配置（平台名称、客服电话等），并写入页面标题
import { useAppStore } from '@/store/app'
useAppStore(pinia).loadConfig()

app.mount('#app')
