<template>
  <div class="feedback-page">
    <div class="page-header">
      <div class="title-line">
        <h1>意见反馈</h1>
        <el-button link type="primary" @click="showHistory">查看反馈记录 ↓</el-button>
      </div>
      <p>向平台提交问题或建议，查看处理进度和回复。</p>
    </div>

    <el-card class="form-card">
      <el-form
        ref="formRef"
        :model="form"
        :rules="rules"
        label-position="top"
        :disabled="submitting"
        @submit.prevent="handleSubmit"
      >
        <el-form-item label="反馈类型" prop="type">
          <el-select v-model="form.type" placeholder="请选择反馈类型" style="width: 100%">
            <el-option label="Bug反馈" value="BUG" />
            <el-option label="功能建议" value="SUGGESTION" />
            <el-option label="投诉" value="COMPLAINT" />
            <el-option label="其他" value="OTHER" />
          </el-select>
        </el-form-item>

        <el-form-item label="标题" prop="title">
          <el-input v-model="form.title" maxlength="256" placeholder="请简要描述问题或建议" />
        </el-form-item>

        <el-form-item label="内容" prop="content">
          <el-input
            v-model="form.content"
            type="textarea"
            maxlength="15000"
            show-word-limit
            :rows="5"
            placeholder="请详细描述您的反馈内容"
          />
        </el-form-item>

        <el-form-item label="联系方式" prop="contact">
          <el-input v-model="form.contact" maxlength="128" placeholder="手机号/邮箱（选填）" />
        </el-form-item>

        <el-button native-type="submit" type="primary" :loading="submitting">提交反馈</el-button>
      </el-form>
    </el-card>

    <section id="history" aria-labelledby="history-heading">
      <div class="fzt-heading">
        <h2 id="history-heading" ref="historyTitle" tabindex="-1">我的反馈</h2>
        <div class="fzt-actions">
          <router-link v-if="record" to="/feedback#history" class="back">查看全部反馈</router-link>
          <el-button :loading="loading" @click="load()">刷新记录</el-button>
        </div>
      </div>
      <p v-if="record" class="fzt-sub scope">仅显示消息关联的这条反馈</p>
      <div v-loading="loading">
        <el-card
          v-for="item in myFeedback"
          :key="item.id"
          class="feedback-item"
          shadow="never"
        >
          <div class="feedback-row">
            <div class="feedback-type">
              <el-tag :type="typeColor(item.type)" size="small">
                {{ typeLabel(item.type) }}
              </el-tag>
            </div>
            <div class="feedback-content">
              <div class="feedback-title">{{ item.title }}</div>
              <div class="feedback-text">{{ item.content }}</div>
              <div class="feedback-meta">
                <span class="meta-time">{{ formatTime(item.createTime) }}</span>
                <el-tag
                  :type="item.status === 1 ? 'success' : 'info'"
                  size="small"
                  effect="plain"
                >
                  {{ item.status === 1 ? '已回复' : '待处理' }}
                </el-tag>
              </div>
              <div v-if="item.reply" class="feedback-reply">
                <div class="reply-label">官方回复：</div>
                <div class="reply-text">{{ item.reply }}</div>
              </div>
            </div>
          </div>
        </el-card>

        <div v-if="error" role="alert" class="history-error">
          {{ record ? '无法打开该条反馈，请重试或查看全部反馈。' : '反馈记录加载失败' }}
          <el-button link type="primary" @click="load()">重新加载</el-button>
        </div>
        <el-empty v-else-if="!loading && !myFeedback.length" description="暂无反馈记录" :image-size="80" />
      </div>

      <el-pagination
        v-if="total > size"
        background
        layout="prev, pager, next"
        :total="total"
        :page-size="size"
        :current-page="page"
        @current-change="loadAndShow"
        style="margin-top: 20px; text-align: center"
      />
    </section>
  </div>
</template>

<script setup>
import { ref, reactive, computed, nextTick, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import { feedbackApi } from '@/api'
import { usePagedQuery } from '@/composables/usePagedQuery'

const route = useRoute()
const router = useRouter()
const formRef = ref(null)
const historyTitle = ref(null)
const submitting = ref(false)
const record = computed(() => {
  const id = route.query.record
  return typeof id === 'string' && /^[1-9]\d*$/.test(id) && Number.isSafeInteger(+id) ? id : ''
})
const { rows: myFeedback, total, page, size, loading, error, load } = usePagedQuery(async params => {
  if (!record.value) return feedbackApi.my(params)
  const feedback = await feedbackApi.detail(record.value)
  return { list: [feedback], total: 1 }
})

const form = reactive({
  type: '',
  title: '',
  content: '',
  contact: '',
})

const rules = {
  type: [{ required: true, message: '请选择反馈类型', trigger: 'change' }],
  title: [{ required: true, whitespace: true, message: '请输入标题', trigger: 'blur' }],
  content: [{ required: true, whitespace: true, message: '请输入反馈内容', trigger: 'blur' }],
}

const typeMap = {
  BUG: { label: 'Bug', color: 'danger' },
  SUGGESTION: { label: '建议', color: 'success' },
  COMPLAINT: { label: '投诉', color: 'warning' },
  OTHER: { label: '其他', color: 'info' },
}

function typeLabel(type) {
  return typeMap[type]?.label || '其他'
}

function typeColor(type) {
  return typeMap[type]?.color || 'info'
}

async function handleSubmit() {
  if (!formRef.value || submitting.value) return
  submitting.value = true
  try {
    if (!await formRef.value.validate().catch(() => false)) return
    await feedbackApi.submit({
      type: form.type,
      title: form.title.trim(),
      content: form.content.trim(),
      contact: form.contact.trim(),
    })
    ElMessage.success('反馈提交成功')
    formRef.value?.resetFields()
    if (record.value) await router.replace('/feedback#history')
    else loadAndShow(1)
  } catch {
    // The request interceptor displays the server message. Preserve the draft.
  } finally {
    submitting.value = false
  }
}

function formatTime(time) {
  if (!time) return ''
  if (typeof time === 'string') return time.replace('T', ' ').substring(0, 19)
  return String(time)
}

function showHistory() {
  historyTitle.value?.focus({ preventScroll: true })
  historyTitle.value?.scrollIntoView({ block: 'start' })
}

async function loadAndShow(number) {
  const result = await load(number)
  await nextTick()
  if (result || error.value) showHistory()
}

watch([record, () => route.hash], ([id, hash]) => {
  if (id || hash === '#history') loadAndShow(1)
  else load(1)
}, { immediate: true })
</script>

<style scoped>
.feedback-page {
  max-width: 800px;
  margin: 0 auto;
  padding: 32px 20px;
}
.page-header {
  margin-bottom: 24px;
}
.title-line {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 8px;
}
.title-line .el-button { min-height: 36px; }
.page-header h1 { font-size: 24px; }
.page-header p {
  color: #666;
}
.form-card {
  margin-bottom: 32px;
}
.back { color: var(--green); font-size: 14px; font-weight: 600; }
.scope { margin: 0 0 12px; }
.history-error {
  padding: 18px;
  background: #fff;
  border: 1px solid var(--line);
  border-radius: 12px;
}
.history-error .el-button { margin-left: 10px; }
.feedback-item {
  margin-bottom: 12px;
}
.feedback-row {
  display: flex;
  gap: 16px;
  align-items: flex-start;
}
.feedback-type {
  flex-shrink: 0;
  padding-top: 2px;
}
.feedback-content {
  overflow-wrap: anywhere;
  flex: 1;
  min-width: 0;
}
.feedback-title {
  font-size: 15px;
  font-weight: 600;
  color: #1a1a2e;
  margin-bottom: 8px;
}
.feedback-text {
  font-size: 14px;
  color: #666;
  line-height: 1.6;
  margin-bottom: 8px;
}
.feedback-meta {
  flex-wrap: wrap;
  display: flex;
  align-items: center;
  gap: 12px;
}
.meta-time {
  font-size: 12px;
  color: #999;
}
.feedback-reply {
  margin-top: 12px;
  padding: 12px;
  background: #f0f9ff;
  border-radius: 8px;
}
.reply-label {
  font-size: 13px;
  font-weight: 600;
  color: var(--green);
  margin-bottom: 4px;
}
.reply-text {
  font-size: 14px;
  color: #333;
  line-height: 1.6;
}
.feedback-text, .reply-text { white-space: pre-wrap; }
@media (max-width: 600px) {
  .feedback-page { padding: 18px 14px 30px; }
  .page-header { margin-bottom: 16px; }
  .page-header p { font-size: 14px; }
  .form-card :deep(.el-button) { width: 100%; min-height: 40px; }
  .feedback-row { flex-direction: column; gap: 8px; }
  .feedback-content { width: 100%; }
}
</style>
