<template>
  <main class="auth">
    <div class="auth-box">
      <aside aria-hidden="true">
        <div class="brand"><img src="/favicon.svg" alt="" width="44" height="44" />{{ app.brandName }}</div>
        <h2>让法律服务<br /><span>触手可及</span></h2>
      </aside>
      <section>
        <router-link to="/" class="back"><el-icon><ArrowLeft /></el-icon> 返回首页</router-link>
        <h1>{{ register ? '创建账号' : '欢迎回来' }}</h1>
        <p v-if="!register && user.sessionExpired" role="alert">登录已过期，请重新登录</p>
        <p v-else-if="!register && afterLogin(route.query.redirect, '')" role="status">请先登录，随后会自动返回原页面。</p>
        <p v-else>{{ register ? '选择与你相符的身份，开启专属服务' : '登录' + app.brandName + '，继续处理法律事务' }}</p>
        <el-form ref="formRef" :model="form" :rules="rules" label-position="top" size="large"
          @submit.prevent="submit" :hide-required-asterisk="true">
          <el-form-item v-if="register" label="身份" prop="userType">
            <el-radio-group v-model="form.userType">
              <el-radio-button value="USER">个人</el-radio-button>
              <el-radio-button value="LAWYER">律师</el-radio-button>
              <el-radio-button value="ENTERPRISE">企业</el-radio-button>
            </el-radio-group>
          </el-form-item>
          <el-form-item prop="account" label="账号">
            <el-input v-model.trim="form.account" name="account" autocomplete="username" maxlength="32" placeholder="请输入账号" :prefix-icon="User" />
          </el-form-item>
          <el-form-item v-if="register" prop="nickname" label="昵称">
            <el-input v-model.trim="form.nickname" name="nickname" autocomplete="nickname" maxlength="64" placeholder="请输入显示名称" />
          </el-form-item>
          <el-form-item v-if="register" label="联系电话（选填）" prop="phone">
            <el-input v-model.trim="form.phone" name="phone" autocomplete="tel" type="tel" maxlength="20" placeholder="请输入联系电话" />
          </el-form-item>
          <el-form-item prop="password" label="密码">
            <el-input v-model="form.password" name="password" type="password" :autocomplete="register ? 'new-password' : 'current-password'"
              :placeholder="register ? '6 至 64 个字符' : '请输入密码'" :prefix-icon="Lock" show-password />
          </el-form-item>
          <el-form-item v-if="register" prop="confirm" label="确认密码">
            <el-input v-model="form.confirm" name="confirm" type="password" autocomplete="new-password" placeholder="请再次输入密码" :prefix-icon="Lock" show-password />
          </el-form-item>
          <el-button type="primary" :loading="loading" native-type="submit">{{ register ? '注册并登录' : '登录' }}</el-button>
        </el-form>
        <p class="switch">{{ register ? '已有账号？' : '还没有账号？' }}
          <router-link :to="{ path: register ? '/login' : '/register', query: route.query }">{{ register ? '去登录' : '免费注册' }}</router-link>
        </p>
      </section>
    </div>
  </main>
</template>

<script setup>
import { ref, reactive } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ArrowLeft, User, Lock } from '@element-plus/icons-vue'
import { ElMessage } from 'element-plus'
import { authApi } from '@/api'
import { useUserStore } from '@/store/user'
import { useAppStore } from '@/store/app'
import { afterLogin } from '../../../shared/redirect'

const props = defineProps({ register: Boolean })
const router = useRouter()
const route = useRoute()
const user = useUserStore()
const app = useAppStore()
const formRef = ref(null)
const loading = ref(false)
const form = reactive({ account: '', password: '', confirm: '', nickname: '', phone: '', userType: 'USER' })
const rules = {
  account: [{ required: true, message: '请输入账号' }, ...(props.register ? [{ min: 3, message: '账号至少 3 个字符' }] : [])],
  password: [{ required: true, message: '请输入密码' }, ...(props.register ? [{ min: 6, max: 64, message: '密码长度需为 6 至 64 个字符' }] : [])],
  confirm: [{ validator: (_, value, done) => done(value === form.password ? undefined : new Error('两次输入的密码不同')), trigger: 'blur' }],
  nickname: [{ required: true, message: '请输入昵称' }],
}

async function submit() {
  if (loading.value) return
  loading.value = true
  try {
    if (!await formRef.value.validate().catch(() => false)) return
    const { account, password, nickname, phone, userType } = form
    const data = props.register
      ? await authApi.register({ account, password, nickname, phone: phone || undefined, userType })
      : await authApi.login({ account, password })
    user.setUser(data)
    const home = { ENTERPRISE: '/enterprise', LAWYER: props.register ? '/lawyer/profile' : '/lawyer' }
    const message = props.register ? '注册成功' : '登录成功'
    await router.replace(afterLogin(route.query.redirect, home[data.userType] || '/'))
    // Mount the toast after navigation so WebKit measures it on the destination page.
    if (user.token === data.token) ElMessage.success(message)
  } catch { /* API errors are displayed by the shared interceptor. */ }
  finally { loading.value = false }
}
</script>

<style scoped>
.auth { min-height: 100dvh; display: grid; place-items: center; padding: 36px 20px; background: radial-gradient(ellipse at top left, #d7e9e3, transparent 55%), #f4f6f3; }
.auth-box { width: min(940px, 100%); display: grid; grid-template-columns: 47% 53%; overflow: hidden; background: white; border-radius: 22px; box-shadow: 0 22px 60px #0f383111; }
aside { background: linear-gradient(#042c29 27%, #032d29cd 37%, transparent 64%), url('@/assets/justice.jpg') 88% bottom / auto 71% no-repeat, #042c29; color: #fff; padding: 46px; font-family: var(--serif); }
.brand { display: flex; gap: 12px; align-items: center; font-weight: 800; font-size: 27px; }
aside h2 { font-size: 36px; line-height: 1.35; letter-spacing: .07em; margin-top: 34px; }
aside span { color: #f3d6a2; }
section { padding: 40px clamp(36px, 5vw, 66px); min-width: 0; }
h1 { font-size: 27px; margin: 25px 0 4px; }
p, .back { font-size: 14px; color: var(--muted); }
.back { display: inline-flex; align-items: center; gap: 4px; }
.back:hover { color: var(--green); }
.el-form { margin: 26px 0 18px; }
.el-button { width: 100%; margin-top: 7px; height: 44px; font-size: 16px; }
.el-radio-group { width: 100%; display: grid; grid-template-columns: repeat(3, 1fr); }
.el-radio-group :deep(.el-radio-button__inner) { width: 100%; padding-inline: 10px; }
.switch { text-align: center; }
.switch a { font-weight: 600; }
@media(max-width: 760px) {
  .auth { padding: 15px; }
  .auth-box { grid-template-columns: minmax(0, 1fr); max-width: 470px; }
  aside { padding: 18px 24px; background: linear-gradient(90deg, #073b34 45%, transparent), url('@/assets/justice.jpg') right 36% / 70% auto no-repeat, #073b34; }
  aside h2 { display: none; }
  .brand { font-size: 23px; }
  section { padding: 22px 24px 30px; }
  h1 { margin-top: 12px; font-size: 24px; }
}
</style>
