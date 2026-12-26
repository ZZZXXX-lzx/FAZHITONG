import { defineStore } from 'pinia'
import { ref, computed } from 'vue'
import { userApi } from '@/api'

function readStoredJson(key, fallback, validate) {
  try {
    const value = JSON.parse(localStorage.getItem(key) || 'null')
    if (validate(value)) return value
  } catch { /* Discard corrupt or obsolete persisted data. */ }
  localStorage.removeItem(key)
  return fallback
}

export const useUserStore = defineStore('user', () => {
  const token = ref(localStorage.getItem('token') || '')
  const userInfo = ref(readStoredJson('userInfo', {},
    value => value !== null && typeof value === 'object' && !Array.isArray(value)))
  const permCodes = ref(readStoredJson('permCodes', [],
    value => Array.isArray(value) && value.every(code => typeof code === 'string')))
  let sessionVersion = 0
  let pendingPerms = null

  const isLoggedIn = computed(() => !!token.value)
  const userType = computed(() => userInfo.value?.userType || '')

  function setUser(data) {
    sessionVersion++
    pendingPerms = null
    permCodes.value = []
    localStorage.removeItem('permCodes')
    token.value = data.token
    userInfo.value = { userId: data.userId, nickname: data.nickname, userType: data.userType }
    localStorage.setItem('userInfo', JSON.stringify(userInfo.value))
    localStorage.setItem('token', data.token)
    loadPerms()
  }

  async function loadPerms() {
    if (!token.value) {
      permCodes.value = []
      localStorage.setItem('permCodes', '[]')
      return
    }
    if (pendingPerms) return pendingPerms
    const version = sessionVersion
    pendingPerms = (async () => {
      try {
        const codes = await userApi.perms()
        if (version !== sessionVersion || localStorage.getItem('token') !== token.value) return
        permCodes.value = Array.isArray(codes) ? codes : []
        localStorage.setItem('permCodes', JSON.stringify(permCodes.value))
      } catch {
        /* 拉取失败保持现状，菜单按角色兜底 */
      } finally {
        if (version === sessionVersion) pendingPerms = null
      }
    })()
    return pendingPerms
  }

  function logout() {
    const previousToken = token.value
    sessionVersion++
    pendingPerms = null
    token.value = ''
    userInfo.value = {}
    permCodes.value = []
    if (localStorage.getItem('token') === previousToken) {
      localStorage.removeItem('userInfo')
      localStorage.removeItem('permCodes')
      localStorage.removeItem('token')
    }
  }

  return { token, userInfo, isLoggedIn, userType, permCodes, setUser, logout, loadPerms }
})
