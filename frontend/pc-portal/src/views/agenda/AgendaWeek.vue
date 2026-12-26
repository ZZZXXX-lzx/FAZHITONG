<template>
  <section v-if="failed || total" class="week fzt-panel" aria-label="七天日程" :aria-busy="loading">
    <div v-if="failed" class="intro">
      <span>日程概览加载失败</span>
      <el-button type="primary" link :loading="loading" @click="load">重试</el-button>
    </div>
    <template v-else>
      <div class="intro">
        <h2>未来 7 天<span>含今天</span></h2>
        <router-link to="/notifications?tab=reminders">日程提醒 ›</router-link>
        <router-link :to="{ name: 'Agenda', query: { view: 'WEEK' } }">查看 {{ total }} 项日程 ›</router-link>
      </div>
      <div class="days">
        <router-link v-for="({ date, count }, index) in days" :key="date"
          :class="{ filled: count, today: index === 0 }" :aria-label="date + '，' + count + ' 项'"
          :to="{ name: 'Agenda', query: { month: date.slice(0, 7), day: date } }">
          <span>{{ index ? dayLabel(date).slice(-2) : '今天' }}</span>
          <time :datetime="date">{{ Number(date.slice(5,7)) }}/{{ Number(date.slice(8)) }}</time>
          <b>{{ count ? count > 99 ? '99+' : count : '—' }}</b>
        </router-link>
      </div>
    </template>
  </section>
</template>

<script setup>
import { computed, onMounted, onBeforeUnmount, ref } from 'vue'
import { agendaApi } from '@/api'
import { useBusinessDay } from '@/composables/useBusinessDay'
import { dayLabel } from '@/utils/agenda'

const days = ref([]), failed = ref(false), loading = ref(false)
const total = computed(() => days.value.reduce((sum, day) => sum + day.count, 0))
let request = 0

async function load() {
  const current = ++request
  loading.value = true
  try {
    const result = await agendaApi.week()
    if (current === request) { days.value = result; failed.value = false }
  } catch {
    if (current === request) failed.value = true
  } finally {
    if (current === request) loading.value = false
  }
}
useBusinessDay(load)
onMounted(load)
onBeforeUnmount(() => { request++ })
defineExpose({ load })
</script>

<style scoped>
.week { display: flex; align-items: center; padding: 14px 18px; margin-bottom: 18px; gap: 20px; container-type: inline-size; }
.intro { display: flex; flex-direction: column; gap: 3px; font-size: 14px; }
.intro h2 { font-size: 17px; font-weight: 600; }
.intro h2 span { font-size: 12px; font-weight: normal; margin-left: 6px; color: var(--muted); }
.intro a:hover { text-decoration: underline; }
.days { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: 8px; flex: 1; }
.days a { border-radius: 9px; display: grid; padding: 6px 10px; gap: 0 3px; align-items: center; color: var(--muted); font-size: 13px; }
time { grid-column: 1; font-size: 14px; font-variant-numeric: tabular-nums; }
b { grid-column: 2; grid-row: 1 / 3; font-size: 20px; font-weight: 550; justify-self: end; }
.days .filled { background: #e7f4ed; color: var(--deep); }
.days .today { background: var(--deep); color: white; }
.days a:hover { outline: 1px solid var(--green); }
@container (max-width: 890px) {
  .days a { display: flex; flex-direction: column; padding: 5px 0 3px; }
  time { font-size: 12px; }
  b { font-size: 17px; }
}
@media (max-width: 820px) {
  .week { display: block; padding: 12px; margin-bottom: 14px; }
  .intro { flex-direction: row; justify-content: space-between; align-items: center; flex-wrap: wrap; }
  .intro h2 { font-size: 16px; }
  .days { margin-top: 10px; gap: 4px; }
  .days a { font-size: 12px; }
}
@media (max-width: 380px) {
  .week { padding: 10px 8px; }
  .days { gap: 2px; }
  time { font-size: 11px; }
}
</style>
