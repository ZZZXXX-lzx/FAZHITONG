<template>
  <div class="fzt-heading"><div><h1>系统配置</h1><p>管理用户端公开展示的名称和联系方式</p></div></div>
  <section class="fzt-panel" v-loading="loading">
    <div v-if="failed">读取配置失败 <el-button link type="primary" @click="load">重新加载</el-button></div>
    <el-form v-else label-position="top" :model="config" @submit.prevent="save" :disabled="loading || saving">
      <el-form-item label="平台名称" required>
        <el-input v-model.trim="config.platform_name" maxlength="64" show-word-limit />
        <p class="fzt-sub">显示在门户导航栏、登录页和浏览器标题中。</p>
      </el-form-item>
      <el-form-item label="客服电话">
        <el-input v-model.trim="config.service_phone" maxlength="32" placeholder="留空则隐藏客服电话" clearable />
        <p class="fzt-sub">公开显示在门户页脚。仅填写可对外公开的电话。</p>
      </el-form-item>
      <el-form-item label="已发布的客户端版本">
        <el-input v-model.trim="config.client_version" maxlength="14" placeholder="如 1.3.3，留空关闭提醒" clearable />
        <p class="fzt-sub">各端均可升级后再填写。低版本门户启动时会提醒用户联系管理员获取安装包。</p>
      </el-form-item>
      <div class="fzt-actions">
        <el-button type="primary" native-type="submit" :disabled="!config.platform_name || !changed" :loading="saving">保存配置</el-button>
        <el-button :disabled="!changed" @click="reset">撤销修改</el-button>
      </div>
    </el-form>
  </section>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue'
import { userApi } from '@/api'
import { ElMessage } from 'element-plus'

const config = ref({})
const saved = ref({})
const loading = ref(true)
const saving = ref(false)
const failed = ref(false)
const changed = computed(() => config.value.platform_name !== saved.value.platform_name
  || config.value.client_version !== saved.value.client_version
  || config.value.service_phone !== saved.value.service_phone)

function reset() {
  config.value = { ...saved.value }
}

async function load() {
  loading.value = true
  try {
    const values = await userApi.systemConfig()
    saved.value = { client_version: values.client_version || '', platform_name: values.platform_name || '法智通', service_phone: values.service_phone || '' }
    reset()
    failed.value = false
  } catch { failed.value = true }
  finally { loading.value = false }
}

async function save() {
  if (saving.value || loading.value || !changed.value || !config.value.platform_name) return
  if (config.value.client_version && !/^\d{1,4}\.\d{1,4}\.\d{1,4}$/.test(config.value.client_version)) {
    ElMessage.warning('版本号请填写三段数字，例如 1.3.3')
    return
  }
  saving.value = true
  try {
    await userApi.saveSystemConfig(config.value)
    saved.value = { ...config.value }
    ElMessage.success('已保存，重新加载门户即可查看')
  } catch { /* 请求失败时保留输入以便重试。 */ }
  finally { saving.value = false }
}

onMounted(load)
</script>

<style scoped>
.el-form { max-width: 520px; }
.fzt-sub { line-height: 1.6; margin-top: 6px; }
</style>
