<template>
  <div class="items">
    <article v-for="row in rows" :key="row.id" class="item" :aria-label="row.title">
      <div class="kind" :class="row.category">
        <el-icon :size="22"><component :is="icons[row.category]" /></el-icon>{{ types[row.category] }}
      </div>
      <div class="description">
        <h3>{{ row.title }}</h3>
        <router-link v-if="!embedded" class="contract" :to="target(row)">
          {{ row.contractTitle }} · {{ row.contractNo || '#' + row.contractId }} ›
        </router-link>
        <div class="meta">
          <span>{{ row.assignee || '未登记跟进人' }}</span>
          <strong v-if="row.amount">{{ yuan(row.amount) }}</strong>
          <span v-if="row.completedOn">实际完成于 {{ row.completedOn }}</span>
        </div>
        <details v-if="row.description || row.clause">
          <summary>{{ row.clause ? '签署条款与执行要求' : '执行要求' }}</summary>
          <p v-if="row.description">{{ row.description }}</p>
          <blockquote v-if="row.clause">{{ row.clause }}</blockquote>
          <template v-if="row.clause">
            <el-button v-if="embedded" type="primary" link @click="$emit('locate', row)">定位签署版 V{{ row.contractRevision }}</el-button>
            <router-link v-else :to="target(row)">查看签署版 V{{ row.contractRevision }} ›</router-link>
          </template>
        </details>
      </div>
      <div class="due">
        <span class="flag" :class="urgency(row)">{{ dueLabel(row) }}</span>
        <time>{{ row.dueDate }} 到期</time>
        <small v-if="row.status === 'OPEN'">{{ row.remindDays ? '提前 ' + row.remindDays + ' 天提醒' : '到期当天提醒' }}</small>
      </div>
      <div class="actions">
        <template v-if="row.status === 'OPEN'">
          <el-button type="primary" plain size="small" @click="$emit('progress', row, 'COMPLETE')">登记完成</el-button>
          <el-button link type="primary" @click="$emit('edit', row)">调整计划</el-button>
        </template>
        <el-button v-else type="primary" plain size="small" @click="$emit('progress', row, 'REOPEN')">重新打开</el-button>
        <el-button link type="primary" @click="$emit('progress', row, '')">履约记录</el-button>
        <el-button v-if="row.status === 'OPEN'" link @click="$emit('progress', row, 'CANCEL')">取消节点</el-button>
      </div>
    </article>
  </div>
</template>

<script setup>
import { BottomLeft, TopRight, Van, Finished, Refresh, Memo } from '@element-plus/icons-vue'
import { types, yuan, dueLabel } from '@/utils/obligations'

const props = defineProps({ rows: { type: Array, required: true }, embedded: Boolean, query: Object })
defineEmits(['progress', 'edit', 'locate'])
const icons = { RECEIVE: BottomLeft, PAY: TopRight, DELIVER: Van, ACCEPT: Finished, RENEW: Refresh, OTHER: Memo }
function target(row) {
  return { name: 'ContractDetail', params: { id: row.contractId }, query: { ...props.query, from: 'obligations', plan: row.id } }
}
function urgency(row) {
  if (row.status !== 'OPEN') return row.status
  if (row.daysLeft < 0) return 'late'
  return row.daysLeft <= row.remindDays ? 'soon' : ''
}
</script>

<style scoped>
.item { display: grid; align-items: start; grid-template-columns: 55px minmax(0, 1fr) 144px 168px; gap: 16px; padding: 21px 0; overflow-wrap: anywhere; border-top: 1px solid var(--line); }
.kind { display: grid; text-align: center; justify-items: center; gap: 3px; border-radius: 10px; font-size: 12px; padding: 8px 0; color: #3a615d; background: #edf3f2; }
.kind.RECEIVE { color: #086053; background: #e5f5ef; }
.kind.PAY { color: #916226; background: #fcf1df; }
.kind.ACCEPT, .kind.DELIVER { color: #385d8a; background: #eaf1fb; }
h3 { font-size: 16px; line-height: 1.55; margin-bottom: 3px; }
.contract { font-size: 14px; }
a:hover { text-decoration: underline; }
.meta { display: flex; align-items: baseline; gap: 2px 14px; flex-wrap: wrap; color: var(--muted); font-size: 13px; margin-top: 3px; }
.meta strong { font-size: 15px; color: var(--ink); font-variant-numeric: tabular-nums; }
details { margin-top: 6px; font-size: 14px; }
summary { color: var(--green); font-size: 13px; cursor: pointer; }
blockquote, details p { white-space: pre-wrap; margin: 7px 0; }
blockquote { padding: 8px 10px; background: #f4f7f6; border-left: 2px solid #94b6ac; }
.due { display: grid; gap: 5px; justify-items: start; font-size: 14px; font-variant-numeric: tabular-nums; }
.due small { font-size: 12px; color: var(--muted); }
.flag { padding: 2px 9px; font-size: 13px; font-weight: 550; color: #355574; background: #eff4fa; border-radius: 6px; }
.flag.late { color: #a02a19; background: #fcece8; }
.flag.soon { color: #855208; background: #fff3d8; }
.flag.DONE { color: var(--green); background: #e8f6f0; }
.flag.CANCELED { color: var(--muted); background: var(--paper); }
.actions { display: grid; grid-template-columns: 1fr 1fr; align-items: center; gap: 12px; padding: 4px 0; }
.actions .el-button { margin: 0; }
@media (max-width: 810px) {
  .item { grid-template-columns: 48px minmax(0, 1fr) 136px; gap: 12px; }
  .actions { grid-column: 2/-1; display: flex; flex-wrap: wrap; }
}
@media (max-width: 600px) {
  .item { grid-template-columns: 44px minmax(0, 1fr); padding: 16px 0; }
  .due, .actions { grid-column: 1/-1; display: flex; align-items: center; flex-wrap: wrap; gap: 6px 10px; font-size: 13px; }
  .due { grid-row: 1; }
  .actions .el-button { font-size: 13px; min-height: 30px; }
  .actions { padding: 0; gap: 6px; justify-content: space-between; }
}
</style>
