<template>
  <section class="reminders fzt-panel" aria-label="履约提醒" v-loading="loading">
    <div class="intro"><el-icon :size="22"><Calendar /></el-icon><h2>履约提醒</h2></div>
    <el-button v-if="failed" type="primary" link @click="load">加载失败，点击重试</el-button>
    <template v-else-if="counts">
      <router-link v-for="[bucket, title, field] in buckets.slice(1, 4)" :key="bucket"
        :to="{ name: 'Obligations', query: { bucket } }" class="metric" :class="{ late: bucket === 'OVERDUE' && counts.overdue }">
        <span>{{ title }}</span><b>{{ counts[field] }}</b>
      </router-link>
    </template>
    <router-link class="more" to="/enterprise/obligations">查看履约清单 ›</router-link>
  </section>
</template>

<script setup>
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { Calendar } from '@element-plus/icons-vue'
import { obligationApi } from '@/api'
import { buckets } from '@/utils/obligations'

const loading = ref(false), failed = ref(false), counts = ref(null)
let version = 0
async function load() {
  const request = ++version
  loading.value = true
  try {
    const data = await obligationApi.summary()
    if (request === version) { counts.value = data; failed.value = false }
  } catch {
    if (request === version) failed.value = true
  } finally { if (request === version) loading.value = false }
}
onMounted(load)
onBeforeUnmount(() => { version++ })
defineExpose({ load, loading })
</script>

<style scoped>
.reminders { display: flex; gap: 14px 32px; justify-content: space-between; align-items: center; padding: 14px 22px; margin-bottom: 20px; flex-wrap: wrap; }
.intro, .metric { display: flex; align-items: center; gap: 10px; }
.intro { color: var(--green); }
h2 { font-size: 17px; color: var(--ink); }
.metric { color: var(--muted); font-size: 14px; }
b { font-size: 21px; color: var(--ink); }
.late b { color: #b42318; }
.more { font-size: 14px; }
a:hover { text-decoration: underline; }
@media (max-width: 820px) {
  .reminders { display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px 4px; padding: 14px; }
  .intro { grid-column: span 2; }
  .metric { font-size: 13px; flex-direction: column; gap: 0; }
  .more { grid-column: 3; grid-row: 1; justify-self: end; font-size: 13px; white-space: nowrap; }
}
</style>
