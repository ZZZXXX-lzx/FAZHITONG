<template>
  <section class="device">
    <h3>本机设置</h3>
    <p>{{ server }}</p>
    <button :disabled="busy" @click="toggleLock">{{ locked ? '关闭' : '开启' }}应用锁</button>
    <button :disabled="busy" @click="toggleAlerts">{{ alerts ? '关闭' : '开启' }}本机提醒</button>
    <p role="status">{{ message }}</p>
    <p>应用锁在启动和切回时使用生物识别或设备密码。提醒仅在应用检测到新消息或到期事项时发送。</p>
  </section>
</template>
<script setup>
import { ref } from 'vue'
import { authenticate } from '@/mobile'
import { LocalNotifications } from '@capacitor/local-notifications'

const server = import.meta.env.VITE_API_BASE === 'setup' ? localStorage.getItem('nativeGateway') : import.meta.env.VITE_API_BASE
const locked = ref(localStorage.getItem('deviceLock') === 'on')
const alerts = ref(localStorage.getItem('nativeAlerts') === 'on')
const busy = ref(false), message = ref('')
async function toggleLock() {
  busy.value = true
  try {
    await authenticate()
    locked.value = !locked.value
    localStorage.setItem('deviceLock', locked.value ? 'on' : 'off')
    message.value = locked.value ? '应用锁已开启' : '应用锁已关闭'
  } catch { message.value = '验证未完成，请检查设备锁设置后重试' }
  finally { busy.value = false }
}
async function toggleAlerts() {
  busy.value = true
  try {
    if (!alerts.value && (await LocalNotifications.requestPermissions()).display !== 'granted') {
      message.value = '请在系统设置中允许通知'
      return
    }
    alerts.value = !alerts.value
    localStorage.setItem('nativeAlerts', alerts.value ? 'on' : 'off')
    message.value = alerts.value ? '本机提醒已开启' : '本机提醒已关闭'
  } catch { message.value = '通知设置失败，请稍后重试' }
  finally { busy.value = false }
}
</script>
<style scoped>
.device { padding: 16px; border-radius: 14px; background: white; margin-top: 16px; overflow-wrap: anywhere }
.device p { font-size: 14px; color: #506560; margin: 8px 0 }
button { background: #e4f5ee; color: #07594f; border: 0; padding: 12px; margin: 4px; border-radius: 9px }
</style>
