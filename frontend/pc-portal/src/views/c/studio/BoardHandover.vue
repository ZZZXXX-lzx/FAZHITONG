<template>
  <HandoverReceipts
    v-if="receipt"
    :source-id="sourceId"
    :initial="receipt"
    @back="closeRecords"
    @open="$emit('open', $event)"
  />
  <HandoverTasks
    v-else-if="sourceId"
    ref="tasks"
    :me="me"
    :key="sourceId"
    :source-id="sourceId"
    :project="project"
    @all-cases="project = null"
    @back="accounts"
    @records="records"
    @saving="$emit('saving', $event)"
    @open="$emit('open', $event)"
  />
  <section v-else class="handover accounts">
    <div class="row top">
      <div>
        <h3>协作账号</h3>
        <small>仅显示我发起的案件，含单独分派和已离队的账号。</small>
      </div>
      <div class="row">
        <button :disabled="busy" @click="load(page)">刷新清单</button>
        <button @click="records()">交接记录</button>
      </div>
    </div>
    <div class="row scope" v-if="project">
      <b>{{ project.name }} · 案件 #{{ project.id }}</b>
      <button @click="selectCase(null)">查看全部案件</button>
    </div>
    <BoardCasePicker v-else filter @change="(_, item) => selectCase(item)" />
    <form class="row search" @submit.prevent="search">
      <input
        type="search"
        autocomplete="off"
        aria-label="查找协作账号"
        maxlength="120"
        v-model="input"
        placeholder="成员备注或完整账号编号"
      />
      <button class="primary" :disabled="busy">查找账号</button>
      <button type="button" @click="reset">重置</button>
    </form>
    <p v-if="busy" role="status">正在核对协作账号与授权…</p>
    <div v-else-if="error" role="alert" class="row">
      {{ error }} <button @click="load(page)">重试</button>
    </div>
    <template v-else-if="result">
      <div class="metrics" aria-label="当前检索范围汇总">
        <button :aria-pressed="!attention" @click="filter(false)">
          全部账号<b>{{ result.summary.people }}</b>
        </button>
        <button :aria-pressed="attention" @click="filter(true)">
          需核查<b>{{ result.summary.attention }}</b>
        </button>
        <div>
          未办任务<b
            >{{ result.summary.ongoing }} <small>/ {{ result.summary.tasks }}</small></b
          >
        </div>
        <div>
          材料授权<b>{{ result.summary.grants }}</b>
        </div>
      </div>
      <p class="explain">
        需核查包括非团队成员、未确认、离队、停用或分工不符的账号。任务按编号去重，材料按账号计授权，均为当前检索范围的汇总。
      </p>
      <div v-if="!result.items.length" class="empty">
        <h3>{{ attention ? '没有需核查的账号' : keyword ? '未找到匹配账号' : '暂无对外协作的任务' }}</h3>
        <p v-if="!keyword && !attention">
          分派任务后可在此核查授权、转交未办任务或关闭已办结任务的访问。已撤回、拒收和已关闭访问的记录不再列出。
        </p>
        <button v-else @click="reset">显示所有账号</button>
      </div>
      <article v-for="p in result.items" :key="p.userId" class="access-row">
        <div>
          <strong>{{ personName(p) }}</strong>
          <div>
            <span :class="['chip', { warn: p.checkCount }]">{{ accessStates[p.memberState] }}</span>
            <small v-if="p.checkCount"> {{ p.checkCount }} 项需核查</small>
          </div>
        </div>
        <div>
          <b>{{ p.ongoing }} 未办 · {{ p.done }} 已办结</b>
          <small
            >{{ p.cases }} 件案件 <span v-if="p.late" class="late"> · 逾期 {{ p.late }} 项</span></small
          >
        </div>
        <div>
          <b>{{ p.files }} 份授权</b>
          <small>已开放 {{ p.admittedFiles }} · 待开放 {{ p.files - p.admittedFiles }}</small>
        </div>
        <button @click="inspect(p.userId)">核查权限</button>
      </article>
      <HandoverPager :page="page" :more="result.more" @turn="load" />
    </template>
  </section>
</template>
<script setup>
import { onMounted, ref } from 'vue'
import { accessStates, personName } from './handover'
import { useHandoverList } from './useHandoverList'
import HandoverTasks from './HandoverTasks.vue'
import HandoverReceipts from './HandoverReceipts.vue'
import HandoverPager from './HandoverPager.vue'
import BoardCasePicker from './BoardCasePicker.vue'

const props = defineProps({ me: Number, target: Object, initialAccount: Number })
defineEmits(['open', 'saving'])
const project = ref(props.target),
  sourceId = ref(props.initialAccount === props.me ? null : props.initialAccount)
const input = ref(''),
  keyword = ref(''),
  attention = ref(false),
  tasks = ref(null),
  receipt = ref(null)
const { result, busy, error, page, load } = useHandoverList('people', () => ({
  caseId: project.value?.id,
  keyword: keyword.value,
  attention: attention.value,
}))
function selectCase(value) {
  project.value = value
  load()
}
function search() {
  keyword.value = input.value.trim()
  load()
}
function filter(value) {
  attention.value = value
  load()
}
function reset() {
  keyword.value = input.value = ''
  filter(false)
}
function inspect(id) {
  sourceId.value = id
  window.scrollTo(0, 0)
}
function accounts() {
  inspect(null)
  load(page.value)
}
function records(row) {
  receipt.value = row || {}
  window.scrollTo(0, 0)
}
function closeRecords() {
  receipt.value = null
  if (!sourceId.value) load(page.value)
  window.scrollTo(0, 0)
}
onMounted(() => {
  if (!sourceId.value) load()
})
defineExpose({ hasDraft: () => !!tasks.value?.hasDraft() })
</script>
<style>
.handover {
  font-variant-numeric: tabular-nums;
}
.handover .top {
  justify-content: space-between;
  margin: 0 0 14px;
}
.handover .top h3,
.handover .top .row {
  margin: 0;
}
.handover .scope,
.handover .explain {
  background: #f1f7f5;
  border-radius: 9px;
  padding: 10px 14px;
  line-height: 1.7;
}
.handover .metrics {
  display: grid;
  gap: 10px;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  margin: 18px 0 12px;
}
.handover .metrics > * {
  text-align: left;
  font-size: 14px;
  border-radius: 11px;
  padding: 12px 16px;
  background: #f3f8f7;
  color: #3c605b;
}
.handover .metrics b {
  font-size: 24px;
  line-height: 1.35;
  display: block;
}
.handover .metrics b small {
  font-weight: 400;
}
.handover .chip {
  display: inline-block;
  color: #105e54;
  background: #e8f4ee;
  border-radius: 9px;
  font-size: 13px;
  padding: 2px 9px;
  margin: 4px 3px 0 0;
}
.handover .warn {
  background: #fff2d9;
  color: #7a4908;
}
.handover .late,
.handover [role='alert'] {
  color: #983f17;
}
.handover .empty {
  padding: 18px 8px;
  text-align: center;
}
.handover .access-row {
  display: grid;
  grid-template-columns: 1.25fr 1fr 1fr auto;
  align-items: center;
  gap: 18px;
  font-size: 14px;
  padding: 16px 0;
}
.handover .access-row strong {
  font-size: 16px;
}
.handover .access-row b {
  display: block;
}
.handover .access-row > *,
.handover .row > * {
  min-width: 0;
  max-width: 100%;
}
@media (max-width: 820px) {
  .handover .access-row {
    grid-template-columns: 1fr 1fr;
    gap: 12px;
  }
}
@media (max-width: 600px) {
  .handover .metrics {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .handover .metrics > * {
    padding: 10px;
  }
  .handover .search > input[type='search'] {
    flex-basis: 100%;
  }
  .handover .access-row {
    grid-template-columns: minmax(0, 1fr);
    gap: 8px;
  }
}
</style>
