<template>
  <section class="plans" :class="{ embedded: contract, 'fzt-panel': contract }" aria-label="合同履约">
    <div class="fzt-heading">
      <div v-if="contract">
        <h2>履约计划</h2>
        <p v-if="snapshot && !focus">{{ snapshot.pending }} 项待履约 · {{ snapshot.overdue }} 项逾期 · {{ snapshot.done }} 项完成</p>
      </div>
      <div v-else>
        <h1>合同履约</h1>
        <p>集中跟进已签署、已归档合同的收付、交付与验收。</p>
      </div>
      <div class="fzt-actions">
        <router-link v-if="contract" to="/enterprise/obligations">全部合同履约 ›</router-link>
        <el-button :icon="Refresh" circle :loading="loading" aria-label="刷新履约计划" @click="reload()" />
        <el-button type="primary" :icon="Plus" @click="add()">新增节点</el-button>
      </div>
    </div>
    <div v-if="!contract" class="metrics" v-loading="loading">
      <div class="money">
        <small>待履约金额 · 人民币</small>
        <div v-for="[name, key] in [['应收', 'receivable'], ['应付', 'payable']]" :key="key">
          <span>{{ name }}</span><strong>{{ snapshot ? yuan(snapshot[key]) : '—' }}</strong>
        </div>
        <small>仅统计筛选范围内已填金额的待履约节点</small>
      </div>
      <div class="alerts">
        <button v-for="[key, label, field] in buckets.slice(0, 4)" :key="key" type="button" :class="key"
          :aria-pressed="filters.bucket === key" @click="filterBy(key)">
          <span>{{ label }}</span><strong>{{ snapshot?.[field] ?? '—' }}</strong>
        </button>
      </div>
    </div>
    <section :class="{ 'fzt-panel': !contract }">
      <div v-if="!contract" class="mobile-filter">
        <el-button :icon="Search" :aria-expanded="expanded" aria-controls="plan-filters" @click="expanded = !expanded">
          {{ expanded ? '收起筛选' : '搜索和筛选' }}{{ filterCount ? '（' + filterCount + '）' : '' }}
        </el-button>
        <el-button v-if="filterCount && !expanded" link type="primary" @click="clear">清除筛选</el-button>
        <span v-else-if="snapshot" class="fzt-sub">共 {{ total }} 项</span>
      </div>
      <form v-if="!contract" id="plan-filters" class="filters" :class="{ expanded }" @submit.prevent="search">
        <el-input v-model="draft.keyword" maxlength="120" clearable placeholder="事项、合同名称、编号或签约方" :prefix-icon="Search" />
        <el-select v-model="draft.category" clearable placeholder="全部类型" aria-label="履约类型">
          <el-option v-for="(label, type) in types" :key="type" :value="type" :label="label" />
        </el-select>
        <el-input v-model="draft.assignee" clearable maxlength="64" placeholder="跟进人" />
        <div class="dates">
          <el-date-picker v-model="draft.fromDate" value-format="YYYY-MM-DD" type="date" placeholder="到期日从" />
          <span>至</span>
          <el-date-picker v-model="draft.toDate" value-format="YYYY-MM-DD" type="date" placeholder="到期日止" />
        </div>
        <div class="fzt-actions">
          <el-button type="primary" native-type="submit">查询</el-button>
          <el-button @click="clear">重置</el-button>
        </div>
      </form>
      <div v-if="focus" class="focus">
        <span>已定位履约节点 #{{ focus }}</span>
        <el-button type="primary" link @click="clear">显示本合同全部节点</el-button>
      </div>
      <div v-else-if="!contract || snapshot?.total" class="buckets" aria-label="履约状态">
        <button v-for="[key, label, field] in states" :key="key" type="button"
          :aria-pressed="filters.bucket === key" @click="filterBy(key)">{{ label }} <span>{{ snapshot?.[field] ?? '—' }}</span></button>
      </div>
      <p v-if="!contract && snapshot" class="fzt-sub hint" :class="{ expanded }">
        截至 {{ snapshot.today }}，共 {{ total }} 项匹配。即将到期指从明天起、已进入各自提醒期的节点。
      </p>
      <div v-loading="loading" :class="{ fetching: loading }">
        <el-button v-if="error" link type="primary" @click="reload()">履约计划加载失败，点击重试</el-button>
        <ObligationList v-else-if="rows.length" :rows="rows" :embedded="!!contract" :query="boardQuery(filters, page)"
          @edit="edit" @progress="progress" @locate="$emit('locate', $event)" />
        <p v-else-if="!loading && contract" class="fzt-sub">{{ focus ? '该履约节点不可用' : snapshot?.total
          ? '该状态下暂无节点' : '尚无履约节点。可从签署版中选取条款，设置到期日和跟进人。' }}</p>
        <el-empty v-else-if="!loading" :image-size="80" description="当前筛选下没有履约节点">
          <el-button v-if="Object.keys(boardQuery(filters, 1)).length" plain @click="clear">查看全部</el-button>
          <el-button v-else type="primary" plain @click="add()">选择已签署合同</el-button>
        </el-empty>
      </div>
      <el-pagination v-if="total > size" small :pager-count="5" layout="prev, pager, next" :current-page="page"
        :total="total" :page-size="size" @current-change="go" />
    </section>
    <ContractPicker v-if="!contract" ref="picker" @select="record => editor.open(record)" />
    <ObligationEditor ref="editor" @saved="saved" @conflict="reload()" />
    <ObligationProgress ref="progressDialog" :today="snapshot?.today" @changed="reload()" />
  </section>
</template>

<script setup>
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { Plus, Refresh, Search } from '@element-plus/icons-vue'
import { ElMessage } from 'element-plus'
import { obligationApi } from '@/api'
import { boardQuery, buckets, readBoard, types, yuan } from '@/utils/obligations'
import { useBusinessDay } from '@/composables/useBusinessDay'
import { usePagedQuery } from '@/composables/usePagedQuery'
import ObligationList from './ObligationList.vue'
import ContractPicker from './ContractPicker.vue'
import ObligationEditor from './ObligationEditor.vue'
import ObligationProgress from './ObligationProgress.vue'

const props = defineProps({ contract: Object })
defineEmits(['locate'])
const route = useRoute(), router = useRouter()
const picker = ref(null), editor = ref(null), progressDialog = ref(null)
const focus = computed(() => props.contract && /^[1-9][0-9]*$/.test(route.query.plan) &&
  Number.isSafeInteger(Number(route.query.plan)) ? Number(route.query.plan) : undefined)
const states = computed(() => [buckets.at(-1), ...buckets.slice(0, -1).filter(([key]) =>
  props.contract || !['OVERDUE', 'TODAY', 'UPCOMING'].includes(key) || key === filters.value.bucket)])
const filters = ref({ bucket: 'ALL' }), draft = ref({}), snapshot = ref(null)
const expanded = ref(false)
const filterCount = computed(() => Object.keys(filters.value).filter(key => key !== 'bucket' && filters.value[key]).length)
const { load, loading, error, rows, page, total, size } = usePagedQuery(async params => {
  const result = await obligationApi.board({ ...params, ...filters.value, contractId: props.contract?.id, obligationId: focus.value })
  return { ...result.records, counts: result.counts }
}, props.contract ? 4 : 10)

async function reload(next = page.value) {
  const result = await load(next)
  if (result) {
    snapshot.value = result.counts
    if (!props.contract && result.page !== next) router.replace({ query: boardQuery(filters.value, result.page) })
  } else if (error.value) snapshot.value = null
}

function read() {
  const state = readBoard(props.contract ? {} : route.query)
  filters.value = state.filters
  draft.value = { ...state.filters }
  reload(state.page)
}
function apply(next, index = 1) {
  const query = boardQuery(next, index)
  if (!props.contract && router.resolve({ query }).fullPath !== route.fullPath) return router.replace({ query })
  filters.value = next
  draft.value = { ...next }
  reload(index)
}
function filterBy(bucket) { apply({ ...filters.value, bucket }) }
function search() {
  if (draft.value.fromDate && draft.value.toDate && draft.value.fromDate > draft.value.toDate) {
    return ElMessage.warning('到期日的起始日期不能晚于截止日期')
  }
  expanded.value = false
  apply(readBoard(draft.value).filters)
}
function go(index) { apply(filters.value, index) }
function clear() {
  expanded.value = false
  if (focus.value) {
    const query = { ...route.query }
    delete query.plan
    return router.replace({ query })
  }
  apply({ bucket: 'ALL' })
}
function add(quote = '') {
  if (props.contract) editor.value.open(props.contract, null, quote)
  else picker.value.open()
}
function edit(row) {
  editor.value.open({ id: row.contractId, title: row.contractTitle, contractNo: row.contractNo, revision: row.contractRevision }, row)
}
function progress(row, action) { progressDialog.value.open(row, action) }
function saved(created) { if (created) clear(); else reload() }
watch(() => route.query, read)
useBusinessDay(() => reload())
onMounted(read)
defineExpose({ add })
</script>

<style scoped>
.plans { min-width: 0; overflow-wrap: anywhere; }
.embedded { margin: 0 0 18px; }
.embedded h2 { font-size: 19px; }
.embedded .fzt-heading { margin-bottom: 12px; }
.embedded .fzt-actions a { font-size: 14px; margin-right: 6px; }
.metrics { display: grid; grid-template-columns: minmax(304px, 1fr) 2fr; gap: 14px; margin-bottom: 20px; }
.money { display: grid; gap: 4px; align-content: center; background: var(--deep); border-radius: 14px; padding: 18px 23px; color: white; }
.money small { font-size: 12px; color: #c7e2da; }
.money small:first-child { color: #f0cf96; font-size: 14px; margin-bottom: 4px; }
.money div { display: flex; justify-content: space-between; gap: 4px 14px; flex-wrap: wrap; align-items: baseline; font-size: 14px; }
.money strong { font-size: 20px; font-variant-numeric: tabular-nums; letter-spacing: .015em; }
.alerts { background: white; border-radius: 14px; border: 1px solid var(--line); display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); }
.alerts button { background: none; border: 0; border-radius: 12px; display: grid; place-content: center; gap: 10px; color: var(--muted); font-size: 14px; padding: 16px 4px; position: relative; }
.alerts button + button::before { position: absolute; content: ''; height: 44%; top: 28%; left: 0; width: 1px; background: var(--line); }
.alerts button:hover, .alerts button[aria-pressed="true"] { background: #eff8f5; outline: 1px solid var(--green); }
.alerts strong { color: var(--deep); font-size: 32px; font-weight: 600; line-height: 1.1; }
.OVERDUE strong { color: #b23625; }
.TODAY strong { color: var(--gold); }
.mobile-filter { display: none; }
.filters { display: grid; grid-template-columns: minmax(180px, 1.6fr) minmax(115px, .9fr) minmax(105px, .8fr) minmax(320px, 2fr) auto; align-items: center; gap: 10px; margin-bottom: 18px; }
.dates { display: flex; align-items: center; gap: 6px; color: var(--muted); font-size: 13px; }
.dates :deep(.el-date-editor) { min-width: 0; width: 100%; }
.buckets, .focus { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin: 8px 0 12px; }
.focus { font-size: 14px; gap: 12px; }
.buckets button { font-size: 14px; color: var(--muted); border: 1px solid transparent; background: none; border-radius: 7px; padding: 5px 12px; }
.buckets button:hover { color: var(--green); background: #f2f7f5; }
.buckets button[aria-pressed="true"] { color: var(--green); background: #e7f4f0; font-weight: 600; }
.buckets span { font-variant-numeric: tabular-nums; margin-left: 4px; }
.hint { margin: 0 0 12px; }
.el-pagination { margin-top: 12px; justify-content: center; }
.fetching { min-height: 90px; }
@media (max-width: 1070px) {
  .filters { grid-template-columns: 1fr 1fr .8fr; }
  .dates { grid-column: span 2; }
}
@media (max-width: 850px) {
  .metrics { grid-template-columns: minmax(0, 1fr); gap: 10px; }
  .alerts strong { font-size: 25px; }
}
@media (max-width: 640px) {
  .mobile-filter { display: flex; justify-content: space-between; align-items: center; gap: 8px; margin-bottom: 10px; }
  .filters:not(.expanded), .hint:not(.expanded) { display: none; }
  .filters { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .filters > :first-child, .filters > :last-child { grid-column: 1/-1; }
  .money { padding: 12px 16px; }
  .fzt-heading { margin-bottom: 14px; gap: 8px; }
  .metrics { margin-bottom: 14px; }
  .money strong { font-size: 17px; }
  .alerts button { font-size: 13px; padding: 12px 0; gap: 4px; }
  .buckets { gap: 2px; }
  .buckets button { padding: 5px 7px; font-size: 13px; }
  .dates :deep(.el-input__wrapper) { padding: 0 6px; }
  .dates :deep(.el-input__prefix-inner > :last-child) { margin-right: 4px; }
}
</style>
