import { gateway } from '@/utils/clients'
import axios from 'axios'
import { ElMessage } from 'element-plus'
import router from '@/router'
import { useUserStore } from '@/store/user'

const request = axios.create({
  baseURL: import.meta.env?.VITE_API_BASE || '/api',
  timeout: 30000,
})

request.interceptors.request.use((config) => {
  if (import.meta.env?.MODE === 'mobile' && import.meta.env.VITE_API_BASE === 'setup') {
    const address = gateway(localStorage.getItem('nativeGateway'))
    if (!address) throw Error('请先绑定服务地址')
    config.baseURL = address
  }
  const { token } = useUserStore()
  // A different tab can switch accounts before this tab receives its storage event.
  if ((localStorage.getItem('token') || '') !== token) {
    return Promise.reject(new Error('登录账号已变更，请刷新页面'))
  }
  if (token) {
    config.headers.Authorization = `Bearer ${token}`
  }
  return config
})

request.interceptors.response.use(
  (response) => {
    const res = response.data
    if (res.code !== 0) {
      if (!response.config?.quiet) ElMessage.error(res.msg || '请求失败')
      return Promise.reject(new Error(res.msg))
    }
    return res.data
  },
  (error) => {
    if (axios.isCancel(error)) return Promise.reject(error)
    if (error.response?.status === 401) {
      const store = useUserStore()
      const authorization = error.config?.headers?.Authorization
      if (!authorization) {
        ElMessage.error(error.response?.data?.msg || '请求未获授权，请检查登录信息')
        return Promise.reject(error)
      }
      if (!store.token || authorization !== `Bearer ${store.token}` || localStorage.getItem('token') !== store.token) {
        return Promise.reject(error)
      }
      store.logout('expired')
      // During profile recovery the route guard knows the pending URL, including its query.
      if (error.config?.restoreSession) return Promise.reject(error)
      // Permissions may expire before the first lazy page has finished loading.
      const current = router.currentRoute.value
      const { path, fullPath } = current.matched?.length === 0
        ? router.resolve(router.options.history.location)
        : current
      if (path !== '/login' && path !== '/register') {
        const redirect = fullPath && fullPath !== '/' ? { redirect: fullPath } : undefined
        router.replace(redirect ? { path: '/login', query: redirect } : '/login')
      }
    } else if (!error.config?.quiet) {
      ElMessage.error(error.response?.data?.msg || error.message || '网络错误')
    }
    return Promise.reject(error)
  }
)

export default request
