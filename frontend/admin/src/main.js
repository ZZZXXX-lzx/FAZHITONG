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

// In development an eager stylesheet avoids dependency reloads on first navigation.
if (import.meta.env.DEV) await import('element-plus/dist/index.css')

const app = createApp(App)
app.use(createPinia())
app.use(router)

app.mount('#app')
