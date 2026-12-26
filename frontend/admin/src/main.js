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
import { useAdminStore } from '@/store/admin'

// In development an eager stylesheet avoids dependency reloads on first navigation.
if (import.meta.env.DEV) await import('element-plus/dist/index.css')

const app = createApp(App)
app.use(createPinia())
app.use(router)

const adminStore = useAdminStore()

// A session changed in another tab. Discard account-specific forms and data.
window.addEventListener('storage', event => {
  if (event.storageArea !== localStorage || (event.key !== 'admin_token' && event.key !== null)) return
  if ((localStorage.getItem('admin_token') || '') !== adminStore.token) window.location.reload()
})

app.mount('#app')
