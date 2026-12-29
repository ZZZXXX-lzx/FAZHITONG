<template>
  <div class="entries">
    <template v-for="(row, index) in rows" :key="row.kind + row.id">
      <h3 v-if="index === 0 || row.itemDate !== rows[index - 1].itemDate">
        <span>{{ label(row.itemDate) }}</span>
        <b v-if="row.itemDate === today">今天</b>
      </h3>
      <article :aria-label="row.title" :class="row.kind">
        <div class="meta">
          <span class="kind"><i></i>{{ sources[row.kind] }}</span>
          <span v-if="row.startTime" class="time">{{ row.startTime }} – {{ row.endTime }}</span>
          <span v-else-if="row.kind === 'EVENT'">全天</span>
          <span v-else-if="row.kind === 'BOARD'">{{ stages[row.category] }}</span>
          <span v-else-if="row.kind === 'OBLIGATION'">{{ types[row.category] }}</span>
          <span v-if="late(row)" class="late">已逾期</span>
          <span v-else-if="row.itemDate === today && row.kind !== 'EVENT'" class="due">今天到期</span>
        </div>
        <h4>{{ row.title }}</h4>
        <div v-if="row.kind === 'OBLIGATION' && (row.amount || row.assignee)" class="detail">
          <strong v-if="row.amount">{{ yuan(row.amount) }}</strong>
          <span v-if="row.assignee">跟进人 {{ row.assignee }}</span>
        </div>
        <div v-if="row.location" class="location">
          <el-icon><Location /></el-icon><span>{{ row.location }}</span>
        </div>
        <router-link v-if="agendaLink(row, query)" class="link" :to="agendaLink(row, query)">
          {{ linkName(row) }} <span aria-hidden="true">›</span>
        </router-link>
        <details v-if="row.note"><summary>备注</summary><p>{{ row.note }}</p></details>
        <div class="actions" v-if="row.kind === 'EVENT' || row.kind === 'TASK' || row.kind === 'OBLIGATION'">
          <template v-if="row.kind === 'EVENT'">
            <el-button type="primary" link :disabled="busy" @click="emit('edit', row)">编辑</el-button>
            <el-button type="danger" link :disabled="busy" @click="emit('remove', row)">删除</el-button>
          </template>
          <template v-else-if="row.kind === 'TASK'">
            <el-button type="primary" link :disabled="busy" @click="emit('edit', row)">{{ row.itemDate ? '调整待办' : '安排日期' }}</el-button>
            <el-button type="primary" link :disabled="busy" @click="emit('complete', row)">完成待办</el-button>
          </template>
          <el-button v-else type="primary" link :disabled="busy" @click="emit('complete', row)">登记完成</el-button>
        </div>
      </article>
    </template>
  </div>
</template>

<script setup>
import { Location } from '@element-plus/icons-vue'
import { sources, dayLabel, agendaLink } from '@/utils/agenda'
import { stages } from '../c/studio/board'
import { types, yuan } from '@/utils/obligations'

const props = defineProps({ rows: Array, today: String, query: Object, busy: Boolean })
const emit = defineEmits(['edit', 'remove', 'complete'])
function late(row) {
  return row.itemDate && row.itemDate < props.today && ['TASK', 'BOARD', 'OBLIGATION'].includes(row.kind)
}
function label(date) {
  return (date && date.slice(0,4) !== props.today.slice(0,4) ? date.slice(0,4) + '年' : '') + dayLabel(date)
}
function linkName(row) {
  if (row.kind === 'BOARD') return '处理团队任务 · ' + row.linkedTitle
  if (row.kind === 'IP') return '查看知识产权' + (row.linkedTitle ? ' · ' + row.linkedTitle : '')
  if (row.kind === 'CONTRACT') return '查看合同' + (row.linkedTitle ? ' · ' + row.linkedTitle : '')
  return (row.linkedTitle || (row.caseId ? '案件' : '合同')) + ' · #' + (row.caseId || row.contractId)
}
</script>

<style scoped>
h3 { display: flex; align-items: center; gap: 8px; margin: 15px 0 0; padding: 7px 12px; background: #f1f6f4; color: var(--ink); font-size: 14px; font-weight: 600; border-radius: 6px; }
h3 b { background: var(--green); color: white; font-size: 11px; border-radius: 4px; padding: 0 6px; }
h4 { margin: 4px 0 0; color: var(--ink); line-height: 1.55; font-size: 16px; font-weight: 600; }
article { padding: 14px 154px 14px 12px; font-size: 14px; position: relative; overflow-wrap: anywhere; }
article + article { border-top: 1px solid var(--line); }
.meta, .actions, .location, .kind { display: flex; align-items: center; }
.meta, .location, summary { color: var(--muted); font-size: 13px; }
.meta { flex-wrap: wrap; gap: 5px 12px; }
.kind { gap: 6px; color: var(--tone); font-weight: 500; }
.kind i { width: 7px; height: 7px; border-radius: 50%; background: var(--tone); }
.EVENT { --tone: #087564; }
.BOARD { --tone: #07677e; }
.TASK { --tone: #5456ad; }
.OBLIGATION { --tone: #976014; }
.CONTRACT { --tone: #245f9b; }
.IP { --tone: #904579; }
.late { color: #ac2e1c; background: #fff0ea; }
.due { color: #925310; background: #fff3e2; }
.late, .due { border-radius: 4px; padding: 0 6px; font-size: 12px; }
.time { font-variant-numeric: tabular-nums; color: var(--ink); font-weight: 500; }
.detail { display: flex; flex-wrap: wrap; gap: 2px 12px; color: var(--muted); margin: 4px 0; font-size: 13px; }
.detail strong { font-size: 14px; color: var(--ink); font-variant-numeric: tabular-nums; }
.link { font-size: 14px; color: var(--green); }
.link:hover { text-decoration: underline; }
.location { gap: 5px; margin-top: 2px; }
.location .el-icon { flex: none; }
details { margin-top: 5px; }
summary { cursor: pointer; }
details p { padding: 8px 10px; margin: 6px 0 0; white-space: pre-wrap; border-left: 2px solid var(--line); }
.actions { position: absolute; right: 5px; top: 17px; gap: 10px; }
.actions .el-button { margin: 0; }
@media (max-width: 1100px) {
  article { padding: 12px 6px; }
  .actions { position: static; margin-top: 5px; gap: 18px; }
  .actions .el-button { min-height: 30px; }
}
</style>
