<template>
  <details v-if="feeds.length" class="freshness" :class="{ inverse: group === 'laws' }">
    <summary>
      <span class="dot" :class="{ alert: !info.online || delayed }"></span>
      {{ info.online ? '每 ' + info.intervalHours + ' 小时自动检查' : '自动检查暂未连接' }}
      <span v-if="last"> · 最近核对 {{ last }}</span>
      <span v-if="delayed"> · 部分来源待重试</span>
    </summary>
    <div class="feed-list">
      <div v-for="feed in feeds" :key="feed.feed">
        <span>{{ names[feed.feed] }}</span>
        <span>{{ feedLabel(feed) }}</span>
      </div>
      <p>时间为各来源上次成功检查的北京时间。收录范围有限，请核对官方原文。</p>
    </div>
  </details>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue'
import { caseApi } from '@/api'

const props = defineProps({ group: { type: String, required: true }, status: Object })
const loaded = ref(null)
const info = computed(() => props.status || loaded.value)
const names = props.group === 'laws'
  ? { national: '国家法律法规数据库', local: '地方性法规', rules: '国家网信办规章', treaties: '外交部多边条约目录' }
  : { guidance: '最高法指导性案例', court: '最高法典型案例', procuratorial: '最高检指导性案例', spp: '最高检典型案例', notices: '最高法不再参照通知',
      jiangsu: '江苏法院网原文索引', ipc: '最高法知产法庭原文索引' }
const feeds = computed(() => (info.value?.feeds || []).filter(f => names[f.feed]))
const delayed = computed(() => feeds.value.some(f => ['error', 'partial', 'interrupted'].includes(f.state)))
const last = computed(() => format(feeds.value.map(f => f.lastSuccess).filter(Boolean).sort().at(-1)))
function format(value) {
  if (!value || !Number.isFinite(Date.parse(value))) return ''
  return new Date(Date.parse(value) + 8 * 3600000).toISOString().slice(0, 16).replace('T', ' ')
}
function feedLabel(feed) {
  const suffix = { running: '检查中', queued: '已排队', partial: '待重试', error: '待重试', interrupted: '待重试' }[feed.state]
  return [format(feed.lastSuccess), suffix].filter(Boolean).join(' · ') || '等待首次检查'
}
onMounted(async () => {
  if (props.group !== 'laws') return
  try { loaded.value = (await caseApi.stats()).library } catch { loaded.value = null }
})
</script>

<style scoped>
.freshness { color: #44665f; margin-top: 8px; font-size: 12px; line-height: 1.7; }
.freshness.inverse { color: #dbf5ef; }
summary { cursor: pointer; width: fit-content; }
.dot { display: inline-block; width: 6px; height: 6px; border-radius: 50%; background: #14977a; margin: 0 4px 2px 0; }
.inverse .dot { background: #90e9ca; }
.dot.alert { background: #d69537; }
.feed-list { padding: 9px 12px; margin-top: 6px; max-width: 425px; border-radius: 8px; background: #edf6f3; color: #234942; }
.feed-list > div { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 2px 10px; }
.feed-list p { margin: 5px 0 0; line-height: 1.5; font-size: 11px; }
</style>
