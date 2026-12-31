<template>
  <section class="messages fzt-panel" aria-label="站内消息" :aria-busy="loading">
    <div class="filters">
      <div class="read-filter" role="group" aria-label="阅读状态">
        <button v-for="(label, key) in readFilters" :key="key" :aria-pressed="state.status === key"
          :disabled="busy" @click="emit('move', { status: key })">{{ label }}</button>
      </div>
      <el-select :model-value="state.type" :empty-values="[null, undefined]" aria-label="消息类别" placeholder="全部类别" :disabled="busy" @change="value => emit('move', { type: value })">
        <el-option label="全部类别" value="" />
        <el-option v-for="[key, label] in typesFor(role)" :key="key" :label="label" :value="key" />
      </el-select>
      <el-button link type="primary" :icon="Finished" :disabled="!unread.length || busy || loading"
        @click="mark(unread, true)">本页标为已读</el-button>
    </div>
    <el-skeleton v-if="loading" :rows="5" animated />
    <div v-else-if="error" class="error" role="alert">
      <p>消息加载失败</p><el-button @click="load">重新加载</el-button>
    </div>
    <template v-else-if="rows.length">
      <article v-for="item in rows" :key="item.id" :class="{ fresh: !item.isRead }" :aria-label="item.title">
        <button class="body" @click="detail.open(item)" :disabled="busy">
          <span class="avatar" :class="item.type">
            <el-icon><component :is="Object.hasOwn(icons, item.type) ? icons[item.type] : Bell" /></el-icon>
          </span>
          <span class="copy">
            <span class="meta"><span>{{ noticeLabel(item) }}</span><time>{{ dateText(item.createTime) }}</time></span>
            <strong>{{ item.title }}</strong>
            <span v-if="item.content" class="snippet">{{ item.content }}</span>
          </span>
        </button>
        <div class="controls">
          <el-button type="primary" link :disabled="busy" @click="detail.open(item)">查看详情</el-button>
          <el-button link :disabled="busy" @click="mark([item.id], !item.isRead)">
            {{ item.isRead ? '标为未读' : '标为已读' }}
          </el-button>
          <el-button link type="danger" :disabled="busy" @click="remove(item)">移除</el-button>
        </div>
      </article>
      <footer>
        <span>共 {{ total }} 条 · 未读优先</span>
        <el-pagination v-if="total > size" small layout="prev, pager, next" :current-page="page"
          :total="total" :page-size="size" :pager-count="5" @current-change="p => emit('move', {}, p)" />
      </footer>
    </template>
    <div v-else class="empty">
      <el-icon><CircleCheck v-if="state.status === 'unread'" /><Message v-else /></el-icon>
      <h2>{{ state.type ? '这个类别暂无匹配的消息' : state.status === 'unread' ? '没有未读消息' : state.status === 'read' ? '没有已读消息' : '还没有消息' }}</h2>
      <p v-if="state.type || state.status !== 'all'">切换类别或阅读状态，查看其他消息。</p>
      <p v-else>收到咨询答复、委托进展或审核结果时，可以在这里查看。</p>
      <el-button v-if="state.type || state.status !== 'all'" @click="emit('move', { type: '', status: 'all' })">查看全部消息</el-button>
      <router-link v-else to="/notifications?tab=reminders">查看日程提醒 ›</router-link>
    </div>
    <NoticeDetail ref="detail" @seen="item => mark([item.id], true)" />
  </section>
</template>

<script setup>
import { computed, ref, watch, onBeforeUnmount } from 'vue'
import { Bell, ChatDotRound, CircleCheck, DocumentChecked, Finished, FirstAidKit, Message, Suitcase, Tickets } from '@element-plus/icons-vue'
import { ElMessageBox, ElMessage } from 'element-plus'
import { notificationApi } from '@/api'
import { useAppStore } from '@/store/app'
import { usePagedQuery } from '@/composables/usePagedQuery'
import { readFilters, noticeLabel, typesFor, dateText } from '@/utils/inbox'
import NoticeDetail from './NoticeDetail.vue'

const props = defineProps({ state: Object, role: String })
const emit = defineEmits(['move'])
const app = useAppStore()
const detail = ref(null), busy = ref(false)
const icons = { BIZ_CONSULT: ChatDotRound, BIZ_RECEIVED: Suitcase, BIZ_ENTRUST: Suitcase,
  BIZ_AID: FirstAidKit, BIZ_FEEDBACK: Tickets, BIZ_ENTERPRISE: DocumentChecked, BIZ_LAWYER: DocumentChecked }
const { rows, total, page, size, loading, error, load: fetchPage } = usePagedQuery(params => {
  const { type, status } = props.state
  return notificationApi.list({ ...params, type: type || undefined, isRead: { unread: 0, read: 1 }[status] })
})
const unread = computed(() => rows.value.filter(row => !row.isRead).map(row => row.id))
let active = true

async function load(options) {
  const silent = options?.silent === true
  const result = await fetchPage(props.state.page, silent)
  if (silent && !result) return
  if (result && result.page !== props.state.page) emit('move', {}, result.page)
  if (active && result) app.refreshInbox()
  return !!result
}
async function mark(ids, read) {
  if (busy.value || !ids.length) return
  busy.value = true
  try {
    await notificationApi.mark([...ids], read)
    if (active && ids.length > 1) ElMessage.success('已更新本页的 ' + ids.length + ' 条消息')
  } catch { /* Refetch the authoritative selection if another window removed a message. */ }
  finally {
    if (active) await load()
    busy.value = false
  }
}
async function remove(item) {
  if (busy.value) return
  busy.value = true
  try {
    await ElMessageBox.confirm('移除后无法恢复这条消息。原业务记录会保留。', '移除消息', {
      type: 'warning', confirmButtonText: '确认移除', cancelButtonText: '取消',
    })
    if (!active) return
    await notificationApi.remove(item.id)
    if (active) { ElMessage.success('消息已移除'); await load() }
  } catch (e) {
    if (active && e?.response?.status === 404) await load()
  } finally { busy.value = false }
}
watch(() => props.state, load, { immediate: true })
onBeforeUnmount(() => { active = false })
defineExpose({ load, loading, busy })
</script>

<style scoped>
.messages { padding: 0; overflow: hidden; }
.filters, .read-filter, article, .body, .meta, .controls, footer { display: flex; align-items: center; }
.filters { flex-wrap: wrap; padding: 16px 23px; gap: 12px 18px; border-bottom: 1px solid var(--line); }
.filters .el-select { width: 160px; }
.filters .el-button { margin-left: auto; }
.read-filter { gap: 3px; padding: 3px; border-radius: 9px; background: #f0f4f2; }
.read-filter button, .body { border: 0; background: none; text-align: left; color: inherit; }
.read-filter button { font-size: 14px; border-radius: 6px; padding: 4px 17px; color: #526965; }
.read-filter [aria-pressed="true"] { background: white; box-shadow: 0 1px 4px #002b2618; color: var(--green); font-weight: 600; }
article { gap: 14px; padding: 5px 24px; border-bottom: 1px solid #e8eeeb; }
article:hover { background: #fafcfb; }
.fresh { background: #f4faf8; }
.body { gap: 17px; flex: 1; min-width: 0; padding: 14px 0; }
.avatar { display: grid; place-items: center; position: relative; flex: none; width: 44px; height: 44px; border-radius: 13px; background: #e4f2ee; color: #09685b; font-size: 22px; }
.BIZ_ENTRUST,.BIZ_RECEIVED { background: #fdf1de; color: #9d641b; }
.BIZ_AID,.BIZ_CONSULT { background: #e8f0fb; color: #355f9c; }
.fresh .avatar::after { position: absolute; top: -3px; right: -3px; content: ''; background: #ba422d; border-radius: 50%; width: 8px; height: 8px; border: 2px solid white; }
.copy { min-width: 0; flex: 1; }
.meta { flex-wrap: wrap; gap: 2px 14px; color: var(--muted); font-size: 12px; }
.meta span { color: var(--green); font-weight: 500; }
strong { display: block; font-weight: 500; font-size: 16px; overflow-wrap: anywhere; margin: 2px 0; }
.fresh strong { font-weight: 670; }
.body:hover strong { color: var(--green); }
.snippet { display: block; color: #566965; font-size: 14px; white-space: nowrap; text-overflow: ellipsis; overflow: hidden; }
.controls { flex-wrap: wrap; gap: 10px; }
.controls .el-button { margin-left: 0; font-size: 13px; }
footer { padding: 16px 24px; justify-content: space-between; flex-wrap: wrap; gap: 12px; color: var(--muted); font-size: 13px; }
.empty, .error { text-align: center; padding: 58px 15px 64px; }
.empty .el-icon { padding: 17px; width: auto; height: auto; font-size: 31px; color: var(--green); background: #ebf6f1; border-radius: 50%; }
.empty h2 { font-size: 18px; margin-top: 12px; }
.empty p, .error p { color: var(--muted); font-size: 14px; margin: 5px 0 16px; }
.el-skeleton { padding: 24px; }
@media (max-width: 740px) {
  .filters { gap: 12px; padding: 12px 14px; }
  .filters .el-select { width: min(142px, 48%); }
  .read-filter { width: 100%; }
  .read-filter button { flex: 1; text-align: center; padding: 5px 0; }
  article { display: block; padding: 0 14px 9px; }
  .body { width: 100%; gap: 12px; align-items: flex-start; padding-bottom: 6px; }
  .avatar { width: 34px; height: 34px; border-radius: 10px; font-size: 18px; }
  .snippet { white-space: normal; overflow-wrap: anywhere; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; }
  .controls { margin-left: 46px; gap: 7px 13px; }
  .controls .el-button { min-height: 32px; }
  footer { padding: 13px 15px; }
}
</style>
