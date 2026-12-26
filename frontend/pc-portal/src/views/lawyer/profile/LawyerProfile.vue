<template>
  <div class="profile">
    <router-link to="/lawyer">‹ 律师工作台</router-link>
    <div class="fzt-heading">
      <div><h1>律师资料</h1><p>{{ user.userInfo.nickname }} · 审核通过后可接收咨询及委托</p></div>
      <el-tag v-if="!loading && !failed" :type="status === 1 ? 'success' : status === -1 ? 'danger' : 'info'">
        {{ ({ 1: '已认证', '-1': '已驳回', 0: '待审核' })[status] || '未提交' }}
      </el-tag>
    </div>
    <div class="fzt-panel" v-loading="loading">
      <div v-if="failed">资料加载失败 <el-button link type="primary" @click="load">重试</el-button></div>
      <el-form v-else :disabled="loading || saving" :model="form" label-position="top" @submit.prevent="save">
        <ProfileReviews kind="LAWYER" :profile-id="profileId" :revision="form.revision" :status="status" />
        <el-form-item label="执业证号" required>
          <el-input v-model.trim="form.practiceCertNo" maxlength="64" placeholder="仅用于资料审核，不在律师大厅公开" />
        </el-form-item>
        <el-form-item label="所属律所" required><el-input v-model.trim="form.lawFirm" maxlength="128" /></el-form-item>
        <el-form-item label="专业领域" required>
          <el-input v-model.trim="form.specialty" maxlength="256" placeholder="用逗号分隔，例如合同纠纷、劳动争议" />
        </el-form-item>
        <el-form-item label="执业年限"><el-input-number v-model="form.yearsExp" :min="0" :max="80" :precision="0" /></el-form-item>
        <el-form-item label="个人简介"><el-input type="textarea" v-model="form.description" :rows="4" maxlength="4000" show-word-limit placeholder="请描述专业背景和经验，避免填写当事人信息" /></el-form-item>
        <el-alert title="提交后将重新审核。审核期间，个人信息暂停在律师大厅展示，接收咨询和委托的功能也将暂停。" :closable="false" type="info" />
        <div class="fzt-actions">
          <el-button type="primary" native-type="submit" :loading="saving" :disabled="loading || !changed">提交审核</el-button>
          <el-button @click="$router.push('/lawyer')">返回工作台</el-button>
        </div>
      </el-form>
    </div>
  </div>
</template>

<script setup>
import ProfileReviews from '../../../../../shared/ProfileReviews.vue'
import { ref, computed, onMounted } from 'vue'
import { ElMessage } from 'element-plus'
import { useUserStore } from '@/store/user'
import { userApi } from '@/api'

const user = useUserStore()
const empty = { practiceCertNo: '', lawFirm: '', specialty: '', yearsExp: 0, description: '' }
const form = ref({ ...empty })
const saved = ref('')
const status = ref(null), profileId = ref(null)
const loading = ref(true)
const failed = ref(false)
const saving = ref(false)
const changed = computed(() => JSON.stringify(form.value) !== saved.value || status.value === -1)

function apply(info) {
  profileId.value = info?.id
  status.value = info?.status
  form.value = Object.fromEntries(Object.entries(empty).map(([key, fallback]) => [key, info?.[key] ?? fallback]))
  form.value.revision = info?.revision
  saved.value = JSON.stringify(form.value)
}
async function load() {
  failed.value = false
  loading.value = true
  try { apply(await userApi.lawyer(user.userInfo.userId)) }
  catch { failed.value = true }
  finally { loading.value = false }
}
async function save() {
  if (saving.value || !changed.value) return
  if (!form.value.practiceCertNo || !form.value.lawFirm || !form.value.specialty) {
    return ElMessage.warning('请填写执业证号、律所和专业领域')
  }
  saving.value = true
  try {
    apply(await userApi.submitLawyer({ ...form.value }))
    ElMessage.success('律师资料已提交，等待审核')
  } catch { /* Preserve the edited profile on failure. */ }
  finally { saving.value = false }
}
onMounted(load)
</script>

<style scoped>
.profile { width: min(720px, calc(100% - 32px)); margin: 24px auto 42px; }
.profile > a { font-size: 14px; }
.fzt-heading { margin-top: 12px; }
.fzt-actions { margin-top: 18px; }
.fzt-panel { min-height: 180px; }
</style>
