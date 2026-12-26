import { defineStore } from 'pinia'
import { ref, computed } from 'vue'
import { userApi, notificationApi } from '@/api'

/**
 * 全局系统配置（后台「系统配置」页可动态调整，前端全站生效）
 * 配置键：platform_name / service_phone
 */
export const useAppStore = defineStore('app', () => {
  const config = ref({})
  const unread = ref(0), due = ref(0), inboxReady = ref(false)
  let inboxRequest = 0
  function resetInbox() {
    inboxRequest++
    unread.value = due.value = 0
    inboxReady.value = false
  }
  async function refreshInbox() {
    const request = ++inboxRequest
    try {
      const result = await notificationApi.overview()
      if (request !== inboxRequest) return
      unread.value = result.unread
      due.value = result.due
      inboxReady.value = true
    } catch {
      if (request === inboxRequest) inboxReady.value = false
    }
  }
  const loaded = ref(false)

  const platformName = computed(() => config.value.platform_name || '法智通')
  const brandName = computed(() => platformName.value === '法智通法律服务平台' ? '法智通' : platformName.value)
  const servicePhone = computed(() => config.value.service_phone || '')

  async function loadConfig() {
    try {
      const cfg = await userApi.systemConfig()
      if (cfg && typeof cfg === 'object') config.value = cfg
    } catch {
      /* 拉取失败保持默认值，不影响页面 */
    } finally {
      loaded.value = true
      applyTitle()
    }
  }

  let currentTitle = ''
  function applyTitle(title = currentTitle) {
    currentTitle = title
    document.title = title ? title + ' - ' + brandName.value : brandName.value + ' - 智能法律服务平台'
  }

  return { brandName, unread, due, inboxReady, resetInbox, refreshInbox, config, loaded, platformName, servicePhone, loadConfig, applyTitle }
})
