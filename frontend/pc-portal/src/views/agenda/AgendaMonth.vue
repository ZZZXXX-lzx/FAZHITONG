<template>
  <section class="month fzt-panel" :class="{ collapsed: !expanded }" aria-label="日历">
    <div class="toolbar">
      <div class="switch">
        <button type="button" aria-label="上个月" :disabled="!prev" @click="emit('month', prev)">
          <el-icon><ArrowLeft /></el-icon>
        </button>
        <el-date-picker :model-value="month" type="month" aria-label="跳转月份" :editable="false"
          :clearable="false" format="YYYY年M月" value-format="YYYY-MM" :disabled-date="outsideRange"
          @change="value => value && emit('month', value)" />
        <button type="button" aria-label="下个月" :disabled="!next" @click="emit('month', next)">
          <el-icon><ArrowRight /></el-icon>
        </button>
      </div>
      <button class="fold" type="button" :aria-expanded="expanded" aria-controls="calendar-grid" @click="expanded = !expanded">
        <el-icon><Calendar /></el-icon>{{ expanded ? '收起' : '展开月历' }}<span v-if="!expanded">{{ monthLabel(month) }}</span>
      </button>
      <el-button plain size="small" @click="choose(today)">今天</el-button>
    </div>
    <div id="calendar-grid" class="grid">
      <span class="dow" v-for="weekday in weekdays" :key="weekday">{{ weekday }}</span>
      <template v-for="(item, pos) in cells" :key="pos">
        <span v-if="!item" aria-hidden="true"></span>
        <button v-else type="button" class="day" :class="{ today: item.date === today }"
          :aria-label="item.date + '，' + item.total + ' 项'" :aria-pressed="day === item.date"
          :aria-current="item.date === today ? 'date' : undefined" @click="choose(item.date)">
          <span>{{ item.number }}</span>
          <span class="marks" v-if="item.total">
            <i v-for="kind in item.kinds" :key="kind" :class="kind"></i>
            <small v-if="item.total > 1 && item.kinds.length < 3">{{ item.total > 99 ? '99+' : item.total }}</small>
          </span>
        </button>
      </template>
    </div>
    <div class="legend">
      <span v-for="key in kinds.filter(k => k !== 'ALL')" :key="key"><i :class="key"></i>{{ sources[key] }}</span>
    </div>
    <div v-if="day" class="choice">
      <span>{{ dayLabel(day) }}</span><el-button type="primary" link @click="emit('month', month)">查看整月</el-button>
    </div>
  </section>
</template>

<script setup>
import { computed, ref, watch } from 'vue'
import { ArrowLeft, ArrowRight, Calendar } from '@element-plus/icons-vue'
import { monthLabel, monthCells, shiftMonth, dayLabel, sources, weekdays } from '@/utils/agenda'

const props = defineProps({ view: String, today: String, month: String, day: String, days: Array, kinds: Array })
const emit = defineEmits(['month', 'day'])
const expanded = ref(props.view === 'MONTH')
watch(() => props.view, view => { expanded.value = view === 'MONTH' })
function choose(day) {
  expanded.value = false
  emit('day', day)
}
const outsideRange = date => date.getFullYear() < 1000 || date.getFullYear() > 9999
const prev = computed(() => shiftMonth(props.month, -1))
const next = computed(() => shiftMonth(props.month, 1))
const cells = computed(() => monthCells(props.month, props.days))
</script>

<style scoped>
.month { padding: 20px; }
.fold { display: none; }
.toolbar, .switch, .legend, .legend span, .choice, .marks { display: flex; align-items: center; }
.toolbar, .choice { justify-content: space-between; gap: 6px; }
.switch { gap: 6px; }
.switch button, .day { border: 0; cursor: pointer; background: transparent; font: inherit; color: var(--ink); }
.switch button { display: grid; place-items: center; border: 1px solid var(--line); border-radius: 50%; height: 32px; width: 32px; }
.switch button:disabled { opacity: .3; cursor: default; }
.switch :deep(.el-date-editor) { width: 141px; font-size: 16px; font-weight: 600; }
.switch :deep(.el-input__wrapper) { background: transparent; box-shadow: none; cursor: pointer; padding-inline: 5px; }
.switch :deep(.el-input__inner) { cursor: pointer; color: var(--ink); text-align: center; }
.switch :deep(.el-input__wrapper:hover), .switch :deep(.is-focus) { background: #edf4f1; }
.grid { display: grid; grid-template-columns: repeat(7,minmax(0,1fr)); gap: 4px; margin: 20px 0 14px; text-align: center; }
.dow { font-size: 13px; color: var(--muted); margin-bottom: 5px; }
.day { height: 55px; padding: 7px 0 4px; position: relative; display: flex; align-items: center; flex-direction: column; gap: 2px; border-radius: 10px; font-size: 15px; line-height: 1.4; font-variant-numeric: tabular-nums; }
.day.today { background: #e2f1eb; color: var(--green); font-weight: 700; box-shadow: inset 0 0 0 1px #a0c9bd; }
.switch button:hover, .day:hover { background: #edf4f1; }
.day[aria-pressed=true] { background: var(--deep); color: white; box-shadow: none; }
.day[aria-pressed=true] .marks i { outline: 1px solid #ffffff80; }
.day[aria-pressed=true] .marks { color: #fff; }
.marks { justify-content: center; gap: 4px; min-height: 14px; color: var(--muted); }
.marks small { font-size: 10px; line-height: 1; }
i:not(.el-icon) { display: inline-block; width: 7px; height: 7px; border-radius: 50%; }
.EVENT { background: #138770; }
.BOARD { background: #087e98; }
.TASK { background: #5c65bf; }
.OBLIGATION { background: #b57824; }
.CONTRACT { background: #3671b4; }
.IP { background: #a65e92; }
.legend { padding-top: 16px; border-top: 1px solid var(--line); gap: 7px 15px; flex-wrap: wrap; color: var(--muted); font-size: 13px; }
.legend span { gap: 6px; }
.choice { margin-top: 12px; color: var(--deep); font-size: 14px; }
@media (max-width: 860px) {
  .month.collapsed { padding: 8px 14px; }
  .collapsed .grid, .collapsed .legend, .collapsed .choice, .collapsed .switch { display: none; }
  .fold { display: inline-flex; align-items: center; justify-content: center; gap: 5px; color: var(--green); font-size: 14px; background: none; border: 0; min-height: 32px; padding: 0; margin-left: auto; }
  .fold span { color: var(--muted); font-size: 13px; margin-left: 6px; }
  .collapsed .fold { margin-left: 0; }
  .toolbar .el-button { min-height: 30px; }
}
@media (max-width: 600px) {
  .month { padding: 14px; }
  .grid { gap: 2px; margin: 14px 0 10px; }
  .day { height: 43px; padding-top: 4px; gap: 0; }
  .marks { gap: 3px; }
  .marks i:not(.el-icon) { width: 5px; height: 5px; }
  .legend { font-size: 12px; gap: 4px 10px; padding-top: 10px; }
  .switch :deep(.el-date-editor) { font-size: 15px; width: 124px; }
  .switch { gap: 3px; }
}
@media (max-width: 380px) {
  .month:not(.collapsed) .fold .el-icon { display: none; }
  .switch :deep(.el-input__prefix) { display: none; }
  .switch :deep(.el-date-editor) { width: 99px; }
  .toolbar { gap: 4px; }
  .toolbar .el-button { padding-inline: 6px; }
}
</style>
