import axios from 'axios'
import { ElMessage } from 'element-plus'
import router from '@/router'
import { useAdminStore } from '@/store/admin'

const request = axios.create({
  baseURL: import.meta.env?.VITE_API_BASE || '/api',
  timeout: 30000,
})

request.interceptors.request.use((config) => {
  const { token } = useAdminStore()
  if ((localStorage.getItem('admin_token') || '') !== token) {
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
      const store = useAdminStore()
      const authorization = error.config?.headers?.Authorization
      if (!authorization) {
        ElMessage.error(error.response?.data?.msg || '请求未获授权，请检查登录信息')
        return Promise.reject(error)
      }
      if (!store.token || authorization !== `Bearer ${store.token}` || localStorage.getItem('admin_token') !== store.token) {
        return Promise.reject(error)
      }
      store.logout('expired')
      const { path, fullPath } = router.currentRoute.value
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
