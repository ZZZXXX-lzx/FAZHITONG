<template>
  <section class="device">
    <h3>本机设置</h3>
    <p>{{ server }}</p>
    <button :disabled="busy" @click="toggleLock">{{ locked ? '关闭' : '开启' }}应用锁</button>
    <button :disabled="busy" @click="toggleAlerts">{{ alerts ? '关闭' : '开启' }}本机提醒</button>
    <fieldset v-if="alerts" @change="saveRules">
      <legend>本机提醒范围</legend>
      <label><input type="checkbox" v-model="rules.messages" /> 新消息</label>
      <label><input type="checkbox" v-model="rules.deadlines" /> 到期事项</label>
      <label><input type="checkbox" v-model="rules.quiet" /> 定时免打扰</label>
      <div v-if="rules.quiet">
        <label v-for="(title,key) in {start:'开始',end:'结束'}" :key="key">
          {{ title }}
          <select v-model.number="rules[key]">
            <option v-for="n in 24" :key="n" :value="n-1">{{ n-1 }}:00</option>
          </select>
        </label>
        <p>按本机时间执行。起止相同表示全天静音，静音期间不补发。</p>
      </div>
    </fieldset>
    <p role="status">{{ message }}</p>
    <p>应用锁在启动和切回时使用生物识别或设备密码。提醒仅在应用检测到新消息或到期事项时发送。</p>
  </section>
</template>
<script setup>
import { ref } from 'vue'
import { alertRules } from '@/utils/alertRules'
import { authenticate } from '@/mobile'
import { LocalNotifications } from '@capacitor/local-notifications'

const server = import.meta.env.VITE_API_BASE === 'setup' ? localStorage.getItem('nativeGateway') : import.meta.env.VITE_API_BASE
const locked = ref(localStorage.getItem('deviceLock') === 'on')
const alerts = ref(localStorage.getItem('nativeAlerts') === 'on')
const busy = ref(false), message = ref('')
const rules = ref(alertRules())
function saveRules() {
  try {
    localStorage.setItem('nativeAlertRules',JSON.stringify(rules.value))
    message.value = '已保存本机提醒设置'
  } catch { message.value = '设置未保存，请检查设备存储空间' }
}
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
fieldset { border:1px solid #b8cfc8; border-radius:10px; padding:10px; margin-top:12px }
label { display:inline-flex; align-items:center; gap:4px; min-height:42px; margin-right:12px }
select { min-height:38px; font-size:16px }
.device { padding: 16px; border-radius: 14px; background: white; margin-top: 16px; overflow-wrap: anywhere }
.device p { font-size: 14px; color: #506560; margin: 8px 0 }
button { background: #e4f5ee; color: #07594f; border: 0; padding: 12px; margin: 4px; border-radius: 9px }
</style>
