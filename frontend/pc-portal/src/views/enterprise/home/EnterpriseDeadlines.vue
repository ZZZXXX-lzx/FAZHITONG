<template>
  <section class="deadlines fzt-panel" aria-label="到期提醒">
    <div class="fzt-heading">
      <div>
        <h2>到期提醒 <span v-if="!failed && !loading">{{ total }} 项</span></h2>
        <p>待签署和已签署的合同，以及已授权的知识产权</p>
      </div>
      <el-radio-group v-model="days" size="small" aria-label="提醒范围" @change="load(1)">
        <el-radio-button v-for="n in [7, 30, 90]" :key="n" :value="n">{{ n }} 天内</el-radio-button>
      </el-radio-group>
    </div>
    <div v-loading="loading" class="dates">
      <div v-if="failed" role="status">到期提醒加载失败 <el-button link type="primary" @click="load()">重试</el-button></div>
      <p v-else-if="!loading && !records.length" class="fzt-sub">未来 {{ days }} 天内暂无到期记录。</p>
      <template v-else-if="!loading">
        <router-link v-for="item in records" :key="item.kind + item.id" :to="link(item)" class="deadline">
          <div class="date" :class="{ urgent: item.daysToExpire <= 7 }">
            <strong>{{ item.daysToExpire === 0 ? '今天到期' : item.daysToExpire + ' 天后到期' }}</strong>
            <time :datetime="item.expireDate">{{ item.expireDate }}</time>
          </div>
          <div class="subject">
            <strong>{{ item.title }}</strong>
            <small>{{ item.kind === 'IP' ? '知识产权 · 已授权' : '合同 · ' + statuses[item.status] }} · #{{ item.id }}</small>
          </div>
          <el-icon aria-hidden="true"><ArrowRight /></el-icon>
        </router-link>
      </template>
    </div>
    <el-pagination v-if="total > pageSize" small layout="prev, pager, next" :pager-count="5"
      :total="total" :current-page="page" :page-size="pageSize" @current-change="load" />
  </section>
</template>

<script setup>
import { ref } from 'vue'
import { ArrowRight } from '@element-plus/icons-vue'
import { contractApi } from '@/api'
import { statuses } from '@/utils/contracts'
import { useLedger } from '../useLedger'

const days = ref(30)
const { records, loading, failed, total, page, pageSize, load } = useLedger(
  contractApi.deadlines, () => ({ days: days.value }), false, 5,
)
const link = item => item.kind === 'IP'
  ? { path: '/enterprise/ip', query: { recordId: String(item.id) } }
  : '/enterprise/contracts/' + item.id

defineExpose({ load, loading })
</script>

<style scoped>
.deadlines { margin-bottom: 22px; }
h2 { font-size: 19px; }
h2 span { font-size: 14px; margin-left: 6px; color: var(--green); font-weight: 500; }
.fzt-heading { margin-bottom: 14px; }
.dates { min-height: 24px; }
.deadline { display: grid; grid-template-columns: 112px minmax(0, 1fr) 18px; align-items: center; gap: 18px; padding: 12px 0; border-top: 1px solid var(--line); font-size: 14px; }
.deadline:hover .subject strong { text-decoration: underline; }
.date, .subject { display: grid; gap: 2px; overflow-wrap: anywhere; }
.date { padding-right: 12px; border-right: 1px solid var(--line); }
.urgent { color: #ac431a; }
time, small { color: var(--muted); font-size: 12px; }
.el-pagination { justify-content: end; margin-top: 10px; flex-wrap: wrap; }
@media(max-width: 620px) {
  .deadline { grid-template-columns: 95px minmax(0, 1fr) 14px; gap: 12px; font-size: 13px; }
  .deadlines { margin-bottom: 16px; }
}
</style>
