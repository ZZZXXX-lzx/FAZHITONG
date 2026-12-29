<template>
  <el-dialog v-model="visible" :title="message?.title || '消息详情'" width="590px"
    class="notice-detail" destroy-on-close @close="invalidate">
    <section v-if="message">
      <div class="meta">{{ noticeLabel(message) }}　{{ dateText(message.createTime) }}</div>
      <p v-if="!link || direct(message)" class="content">{{ message.content || '暂无正文' }}</p>
      <el-skeleton v-else-if="loading" :rows="4" animated />
      <div v-else-if="error" class="retry" role="alert">
        <p>未能打开关联记录，请检查记录是否仍可访问。</p>
        <el-button plain type="primary" @click="open(message)">重新加载</el-button>
      </div>
      <template v-else-if="record">
        <template v-if="message.type === 'BIZ_CONSULT'">
          <h3>{{ record.title }}</h3>
          <p>{{ record.question }}</p>
          <div class="reply"><strong>律师答复</strong><p>{{ record.answer }}</p></div>
        </template>
        <template v-else-if="message.type === 'BIZ_FEEDBACK'">
          <h3>{{ record.title }}</h3>
          <p>{{ record.content }}</p>
          <div class="reply"><strong>最新回复</strong><p>{{ record.reply }}</p></div>
        </template>
        <template v-else-if="message.type === 'BIZ_AID'">
          <h3>援助申请 #{{ record.id }} · {{ record.status === 1 ? '已通过' : '未通过' }}</h3>
          <div class="reply"><strong>审核意见</strong><p>{{ record.reviewRemark || '未填写意见' }}</p></div>
          <p v-if="record.assignedLawyerId">指派律师账号 #{{ record.assignedLawyerId }}</p>
        </template>
        <template v-else-if="record.kind === 'ENTERPRISE' || record.kind === 'LAWYER'">
          <h3>第 {{ record.revision }} 版资料 · {{ record.decision === 1 ? '已通过' : '已驳回' }}</h3>
          <div class="reply"><strong>本次审核意见</strong><p>{{ record.remark || '未填写补充意见' }}</p></div>
          <p class="meta">此处显示该版本的结论。重新提交后，请在资料页查看最新状态。</p>
        </template>
        <template v-else>
          <h3>{{ record.title }}</h3>
          <p>委托 #{{ record.id }}　当前状态 · {{ states[record.status] || '待核对' }}</p>
          <div v-if="record.lawyerRemark" class="reply"><strong>律师留言</strong><p>{{ record.lawyerRemark }}</p></div>
          <p v-if="record.acceptTime">受理时间　{{ dateText(record.acceptTime) }}</p>
          <p v-if="record.finishTime">完成时间　{{ dateText(record.finishTime) }}</p>
        </template>
      </template>
    </section>
    <template #footer>
      <el-button @click="visible = false">关闭</el-button>
      <router-link v-if="link && (record || direct(message)) && !error" :to="link.to" class="el-button el-button--primary">{{ link.label }}</router-link>
    </template>
  </el-dialog>
</template>

<script setup>
import { computed, onBeforeUnmount, ref } from 'vue'
import { consultationApi, feedbackApi, legalAidApi, lawyerServiceApi, profileReviewApi } from '@/api'
import { noticeLabel, detailLink, dateText } from '@/utils/inbox'

const emit = defineEmits(['seen'])
const visible = ref(false), loading = ref(false), error = ref(false)
const message = ref(null), record = ref(null)
const link = computed(() => message.value && detailLink(message.value))
const states = { 0: '待受理', 1: '已受理', 2: '办理中', 3: '已完成', 5: '已取消' }
const direct = item => ['BIZ_TEAM', 'BIZ_TASK', 'BIZ_TASK_DUE', 'BIZ_STUDIO', 'BIZ_LAW', 'BIZ_CASE_MATCH', 'BIZ_CASE_UPDATE'].includes(item.type)
const readers = {
  BIZ_CONSULT: consultationApi.getById,
  BIZ_FEEDBACK: feedbackApi.detail,
  BIZ_AID: legalAidApi.getById,
  BIZ_RECEIVED: lawyerServiceApi.getById,
  BIZ_ENTRUST: lawyerServiceApi.getById,
  BIZ_LAWYER: id => profileReviewApi.detail('LAWYER', id),
  BIZ_ENTERPRISE: id => profileReviewApi.detail('ENTERPRISE', id),
}
let request = 0

function invalidate() {
  request++
  record.value = null
}

async function open(item) {
  const current = ++request
  message.value = item
  visible.value = loading.value = true
  error.value = false
  record.value = null
  try {
    if (link.value && !direct(item)) {
      const data = await readers[item.type](item.refId)
      if (current !== request) return
      if (!data || String(data.id) !== String(item.refId)) throw new Error('关联记录不匹配')
      record.value = data
    }
    if (current === request && item.isRead === 0) emit('seen', item)
  } catch {
    if (current === request) error.value = true
  } finally {
    if (current === request) loading.value = false
  }
}
defineExpose({ open })
onBeforeUnmount(invalidate)
</script>

<style scoped>
section { line-height: 1.75; max-height: 56dvh; overflow-y: auto; overflow-wrap: anywhere; }
h3 { font-size: 17px; margin: 17px 0 6px; color: var(--ink); }
p { margin: 5px 0; white-space: pre-wrap; }
.content, .retry { margin: 14px 0; }
.meta { font-size: 13px; color: var(--muted); }
.reply { padding: 14px 18px; border-radius: 10px; background: #eef6f3; margin: 14px 0; }
.reply strong { color: var(--green); }
</style>
