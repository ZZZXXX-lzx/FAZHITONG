<template>
  <section class="workload">
    <div class="row line">
      <h3>{{ project ? project.name + ' · 案件 #' + project.id : '我发起的全部案件' }}</h3>
      <button v-if="project" :disabled="busy" @click="select(null)">统计全部案件</button>
      <button :disabled="busy" @click="load(page)">刷新统计</button>
    </div>
    <small
      >任务按当前状态统计，待办只归当前处理人。日期仅筛选有效工时，已撤回任务的实际用时保留。作废记录不计入工时。</small
    >
    <form class="row range" @submit.prevent="apply">
      <label
        >工时起日<input type="date" min="1000-01-01" max="9999-12-31" v-model="from" :disabled="busy"
      /></label>
      <label
        >工时止日<input type="date" min="1000-01-01" max="9999-12-31" v-model="to" :disabled="busy"
      /></label>
      <button class="primary" :disabled="busy">应用日期</button>
      <button type="button" :disabled="busy" @click="resetRange">全部日期</button>
    </form>
    <p v-if="error" role="alert">{{ error }}</p>
    <p v-if="busy" role="status">正在汇总各任务…</p>
    <template v-else-if="report">
      <div class="row line">
        <small>统计时间 {{ report.asOf.replace('T', ' ') }}　·　工时范围 {{ rangeLabel }}</small>
        <button :disabled="!report.people.length" @click="download">导出成员统计 CSV</button>
      </div>
      <div class="metrics">
        <div v-for="[label, value] in metrics" :key="label">
          <small>{{ label }}</small><strong>{{ value }}</strong>
        </div>
      </div>
      <template v-if="totals.total">
        <p>
          其中 {{ totals.offered }} 项待接收，{{ totals.review }} 项待复核。累计退回
          {{ totals.returnCount }} 次，{{ totals.unanswered }} 条意见待答复，{{
            totals.answered
          }}
          条待确认。已拒收或撤回 {{ totals.closed }} 项。
        </p>
        <div class="row line">
          <h3>成员分工</h3>
          <div class="row sort">
            <button v-for="(name, key) in sorts" :key="key" :aria-pressed="sort === key" @click="sort = key">
              {{ name }}
            </button>
          </div>
        </div>
        <small
          >经办办结与复核办结分别计入对应成员。导出文件仅含编号、日期和数量，不含姓名、备注、任务标题或材料。</small
        >
        <p v-if="!people.length">当前没有有效任务和所选时段的工时记录。</p>
        <article class="person" v-for="row in people" :key="row.userId">
          <div class="identity">
            <strong>{{ row.userId === me ? '本人' : row.label || '协作账号' }} · #{{ row.userId }}</strong>
            <span v-if="row.late" class="late">逾期 {{ row.late }}</span>
            <div class="bar" :aria-label="sorts[sort] + ' ' + row[sort]" role="img">
              <i :style="{ width: (100 * row[sort]) / maxValue + '%' }"></i>
            </div>
          </div>
          <div>
            <b>{{ row.toHandle }} 待经办 · {{ row.toReview }} 待复核</b
            ><small>已办结　经办 {{ row.handled }}　复核 {{ row.reviewed }}</small>
          </div>
          <div>
            <b>{{ row.unanswered }} 待答复 · {{ row.answered }} 待确认</b
            ><small>{{ row.entries }} 笔工时　{{ timeText(row.minutes) }}</small>
          </div>
          <div class="links">
            <button :disabled="!row.pending" @click="$emit('person', row, project)">查看待办</button>
            <button v-if="row.userId !== me" @click="$emit('handover', row.userId, project)">交接与权限</button>
          </div>
        </article>
        <div class="row line">
          <h3>案件明细</h3>
          <small>优先展示逾期和待办较多的案件</small>
        </div>
        <article class="matter" v-for="item in report.cases.items" :key="item.id">
          <div>
            <strong>{{ item.name }}　#{{ item.id }}</strong>
            <div>
              <small
                >共 {{ item.total }} 项　·　待办 {{ item.pending }}　·　逾期 {{ item.late }}　·　办结
                {{ item.done }}　·　{{ timeText(item.minutes) }}</small
              >
            </div>
          </div>
          <div class="row">
            <button v-if="!project" @click="select(item)">单案统计</button>
            <button @click="$emit('choose', item)">查看案件</button>
          </div>
        </article>
        <div class="row" v-if="page > 1 || report.cases.more">
          <button :disabled="page <= 1" @click="load(page - 1)">上一页</button>第 {{ page }} 页
          <button :disabled="!report.cases.more" @click="load(page + 1)">下一页</button>
        </div>
      </template>
      <p v-else>暂无由你发起的案件。新建或分派任务后，可在这里按案件和参与人汇总。</p>
    </template>
  </section>
</template>
<script setup>
import { computed, onMounted, ref } from 'vue'
import request from '@/api/request'
import { useUserStore } from '@/store/user'
import { messageOf } from './board'
import { timeText, workloadCsv } from './team'
import { save } from './files'
const props = defineProps({ target: Object })
defineEmits(['choose', 'person', 'handover'])
const me = useUserStore().userInfo.userId
const project = ref(props.target),
  from = ref(''),
  to = ref(''),
  range = ref({}),
  page = ref(1)
const report = ref(null),
  busy = ref(false),
  error = ref('')
const totals = computed(() => report.value?.totals)
const sorts = { pending: '按待办', late: '按逾期', minutes: '按工时' }
const rangeLabel = computed(() => {
  const { from, to } = range.value
  if (from && to) return from + ' 至 ' + to
  return from ? '自 ' + from + ' 起' : to ? '截至 ' + to : '全部日期'
})
const sort = ref('pending')
const people = computed(() =>
  [...report.value.people].sort((a, b) => b[sort.value] - a[sort.value] || a.userId - b.userId),
)
const maxValue = computed(() => people.value[0]?.[sort.value] || 1)
const metrics = computed(() => {
  const t = totals.value
  return [
    ['案件', t.cases + ' 件'],
    ['待办任务', t.pending + ' 项'],
    ['其中逾期', t.late + ' 项'],
    ['已办结', t.done + ' 项'],
    ['有效工时', timeText(t.minutes)],
  ]
})
function resetRange() {
  from.value = to.value = ''
  apply()
}
function apply() {
  if (from.value && to.value && from.value > to.value) {
    error.value = '工时起日不能晚于止日。'
    return
  }
  range.value = { from: from.value || undefined, to: to.value || undefined }
  load(1)
}
function select(value) {
  project.value = value
  load(1)
  window.scrollTo(0, 0)
}
async function load(n) {
  busy.value = true
  error.value = ''
  try {
    report.value = await request.get('/user/board/workload', {
      params: { caseId: project.value?.id, page: n, ...range.value },
      quiet: true,
    })
    page.value = n
  } catch (e) {
    report.value = null
    error.value = messageOf(e, '统计暂不可用，请刷新。')
  } finally {
    busy.value = false
  }
}
function download() {
  const csv = workloadCsv({ ...report.value, people: people.value }, project.value?.id, range.value)
  save(
    new Blob([csv], { type: 'text/csv;charset=utf-8' }),
    '成员工作量-' + (project.value?.id || '全部') + '-' + report.value.today + '.csv',
  )
}
onMounted(() => load(1))
</script>
<style scoped>
.workload .line,
.matter {
  justify-content: space-between;
}
.line h3,
.line .sort,
.matter .row {
  margin: 0;
}
.line h3 {
  flex: 1 1 180px;
}
.range {
  align-items: flex-end;
  background: #f5f8f7;
  padding: 14px;
  border-radius: 12px;
}
.metrics {
  display: grid;
  grid-template-columns: repeat(4, 1fr) minmax(200px, 1.5fr);
  gap: 10px;
}
.metrics div {
  background: #edf7f3;
  padding: 14px 16px;
  border-radius: 10px;
}
.metrics div:first-child {
  background: #07594f;
  color: white;
}
.metrics div:first-child small {
  color: #d7f3eb;
}
.metrics strong {
  display: block;
  font-size: 21px;
  font-variant-numeric: tabular-nums;
}
.person {
  display: grid;
  grid-template-columns: 1.15fr 1fr 1fr auto;
  gap: 24px;
  align-items: center;
  font-size: 14px;
}
.links {
  display: flex;
  flex-wrap: wrap;
  flex-direction: column;
  gap: 6px;
}
.person small {
  display: block;
}
.late {
  color: #a13f20;
  font-size: 13px;
  margin-left: 10px;
}
.bar {
  margin: 6px 0;
  height: 6px;
  background: #ebf2f0;
  overflow: hidden;
  border-radius: 5px;
}
.bar i {
  display: block;
  height: 100%;
  border-radius: 5px;
  background: #138678;
}
.matter {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}
[role='alert'] {
  color: #97351c;
}
@media (max-width: 800px) {
  .metrics {
    grid-template-columns: repeat(2, 1fr);
  }
  .metrics div:last-child {
    grid-column: 1/-1;
  }
  .person {
    grid-template-columns: 1fr 1fr;
    gap: 10px;
  }
  .identity {
    grid-column: 1/-1;
  }
}
@media (max-width: 480px) {
  .person {
    grid-template-columns: 1fr;
  }
  .person small {
    display: inline;
    margin-left: 8px;
  }
  .metrics strong {
    font-size: 19px;
  }
  .metrics div {
    padding: 10px 12px;
  }
  .sort {
    gap: 5px;
  }
  .sort button {
    padding: 6px 9px;
  }
}
</style>
