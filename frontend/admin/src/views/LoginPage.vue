<template>
  <main class="auth">
    <section>
      <img src="/favicon.svg" alt="" width="52" height="52" />
      <h1>法智通管理后台</h1>
      <p v-if="account.sessionExpired" role="alert">登录已过期，请重新登录</p>
      <p v-else>使用管理员账号登录</p>
      <el-form ref="formRef" label-position="top" :model="form" :rules="rules" size="large" hide-required-asterisk @submit.prevent="submit">
        <el-form-item label="账号" prop="account">
          <el-input v-model.trim="form.account" placeholder="请输入管理员账号" name="account" autocomplete="username" :prefix-icon="User" />
        </el-form-item>
        <el-form-item label="密码" prop="password">
          <el-input v-model="form.password" type="password" placeholder="请输入密码" name="password" autocomplete="current-password" :prefix-icon="Lock" show-password />
        </el-form-item>
        <el-button type="primary" :loading="loading" native-type="submit">登录</el-button>
      </el-form>
    </section>
  </main>
</template>

<script setup>
import { ref, reactive } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { User, Lock } from '@element-plus/icons-vue'
import { ElMessage } from 'element-plus'
import request from '@/api/request'
import { useAdminStore } from '@/store/admin'
import { afterLogin } from '../../../shared/redirect'

const router = useRouter()
const route = useRoute()
const account = useAdminStore()
const formRef = ref(null)
const loading = ref(false)
const form = reactive({ account: '', password: '' })
const rules = { account: [{ required: true, message: '请输入账号' }], password: [{ required: true, message: '请输入密码' }] }

async function submit() {
  if (loading.value) return
  loading.value = true
  try {
    if (!await formRef.value.validate().catch(() => false)) return
    const data = await request.post('/auth/login', { ...form })
    if (data.userType !== 'ADMIN') return ElMessage.error('此账号没有管理权限')
    account.setUser(data)
    await router.replace(afterLogin(route.query.redirect))
  } catch { /* The interceptor shows errors. */ }
  finally { loading.value = false }
}
</script>

<style scoped>
.auth { min-height: 100dvh; display: grid; place-items: center; padding: 20px; background: radial-gradient(ellipse at 15% 0, #23584f, #063630 70%); }
section { padding: clamp(26px, 6vw, 44px); border-radius: 18px; background: #fff; width: min(420px, 100%); box-shadow: 0 16px 48px #03221b42; }
h1 { margin-top: 10px; font-size: 24px; }
p { font-size: 14px; color: var(--muted); margin: 5px 0 24px; }
.el-button { width: 100%; font-size: 16px; margin-top: 8px; }
</style>
