<template>
  <div v-if="key || enabled" class="desktop-setting">
    <button type="button" class="el-button" :disabled="busy" :aria-pressed="enabled" @click="toggle">
      {{ enabled ? '关闭网页推送' : '开启网页推送' }}
    </button>
    <span role="status">{{ message || '浏览器允许时，关闭页面也可收到新消息提示。仅显示通用提醒，订阅有效期 30 天。' }}</span>
  </div>
</template>
<script setup>
import { onMounted, ref } from 'vue'
import { useUserStore } from '@/store/user'
import { disconnect, savedDevice, saveDevice } from '@/utils/push'

const user = useUserStore()
const token = user.token
const key = ref(''), busy = ref(false), enabled = ref(false), message = ref('')
const active = () => user.token === token && localStorage.getItem('token') === token

onMounted(async () => {
  if (location.protocol !== 'https:' || !navigator.serviceWorker || !window.PushManager) return
  try {
    const old = savedDevice()
    const reg = await navigator.serviceWorker.getRegistration()
    if (!reg?.active || !active()) return
    enabled.value = !!(old && old.owner === user.userInfo.userId && old.expires > Date.now() && await reg.pushManager.getSubscription())
    const response = await fetch('/api/device/key',{cache:'no-store'})
    if (response.ok) key.value = (await response.json()).data || ''
  } catch { /* Optional service not installed. */ }
})

async function toggle() {
  if (busy.value || !active()) return
  busy.value = true
  let subscription
  try {
    if (enabled.value) {
      await disconnect(token)
      enabled.value = false
      message.value = '网页推送已关闭'
      return
    }
    if (await Notification.requestPermission() !== 'granted') throw Error()
    const reg = await navigator.serviceWorker.ready
    if (!active()) return
    const old = await reg.pushManager.getSubscription()
    if (old) await old.unsubscribe()
    subscription = await reg.pushManager.subscribe({ userVisibleOnly:true, applicationServerKey:key.value })
    if (!active()) throw Error()
    const result = await fetch('/api/device/subscription',{
      method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
      body: JSON.stringify(subscription.toJSON()),
    })
    if (!result.ok) throw Error()
    const {data} = await result.json()
    if (!data?.id || !active()) throw Error()
    saveDevice({...data, owner:user.userInfo.userId})
    enabled.value = true
    message.value = '网页推送已开启，退出账号后停止。'
  } catch {
    await subscription?.unsubscribe().catch(()=>{})
    message.value = '设置失败，请检查浏览器通知权限和推送服务后重试。'
  } finally { busy.value = false }
}
</script>
