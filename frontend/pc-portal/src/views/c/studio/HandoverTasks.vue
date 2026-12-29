<template>
  <HandoverReview
    v-if="review"
    :me="me"
    :source-id="sourceId"
    :person="person"
    :operation="operation"
    :rows="chosen"
    v-model:reason="reason"
    v-model:target="target"
    @saving="$emit('saving', $event)"
    @back="edit"
    @refresh="refresh"
    @submitted="$emit('records', $event)"
  />
  <section v-else class="handover checklist">
    <div class="row top">
      <div>
        <h3>{{ personName(person) }}</h3>
        <span v-if="person.memberState" :class="['chip', { warn: summary?.checkCount }]">{{
          accessStates[person.memberState]
        }}</span>
        <small v-if="summary">
          {{ summary.cases }} 件案件 · {{ summary.total }} 项任务 · {{ summary.files }} 份授权</small
        >
      </div>
      <div class="row">
        <button @click="leave('back')">返回账号列表</button>
        <button @click="leave('records')">交接记录</button>
      </div>
    </div>
    <div v-if="project" class="row scope">
      <b>{{ project.name }} · 案件 #{{ project.id }}</b>
      <button @click="removeCase">查看全部案件</button>
    </div>
    <form class="row search" @submit.prevent="search">
      <input
        type="search"
        aria-label="检索授权任务"
        autocomplete="off"
        v-model="input"
        maxlength="120"
        placeholder="案件名、任务标题或任务编号"
      />
      <select aria-label="协作分工" :value="duty" @change="role($event)">
        <option value="ALL">全部分工</option>
        <option value="HANDLER">经办</option>
        <option value="REVIEWER">复核</option>
      </select>
      <button :disabled="busy">检索</button>
      <button type="button" :disabled="busy" @click="refresh">刷新清单</button>
      <button type="button" @click="reset">重置</button>
    </form>
    <p v-if="busy" role="status">正在核对任务分工和材料授权…</p>
    <div v-else-if="error" role="alert" class="row">
      {{ error }} <button @click="load(page)">重试</button>
    </div>
    <template v-else-if="result">
      <div class="metrics action-grid" aria-label="操作范围">
        <button
          v-for="(label, key) in operations"
          :key="key"
          :aria-pressed="operation === key"
          @click="change(key)"
        >
          {{ label }} <b>{{ summary[counterKey[key]] }}</b>
        </button>
      </div>
      <p v-if="summary.checkCount" class="explain warn">
        有 {{ summary.checkCount }} 项任务的参与人未在当前团队内或分工不匹配。退出团队后，原任务授权仍然保留。
      </p>
      <p class="explain">{{ guidance[operation] }}</p>
      <div v-if="!result.items.length" class="empty">
        <h3>当前没有符合条件的任务</h3>
        <p v-if="!summary.total && !keyword && duty === 'ALL'">
          已拒收、已撤回、已转交或已关闭该账号访问的任务不再列出。历史操作可查阅交接记录。
        </p>
        <button v-else @click="reset">显示全部任务</button>
      </div>
      <template v-else>
        <div class="row pick-bar" v-if="selectable">
          <button @click="toggle(result.items, !allSelected)">
            {{ allSelected ? '取消本页' : '选择本页' }}
          </button>
          <small>每批最多 {{ batchLimit }} 项，翻页保留已选任务。</small>
        </div>
        <article
          class="access-row"
          v-for="item in result.items"
          :key="item.id"
          :class="{ checked: selected.has(item.id) }"
        >
          <div class="task-heading">
            <input
              v-if="selectable"
              type="checkbox"
              :checked="selected.has(item.id)"
              :aria-label="'选择任务 #' + item.id"
              :disabled="chosen.length >= batchLimit && !selected.has(item.id)"
              @change="toggle([item], $event.target.checked)"
            />
            <div>
              <small>{{ item.caseName }} · 任务 #{{ item.id }}</small>
              <strong>{{ item.title }}</strong>
              <small v-if="selected.has(item.id) && selected.get(item.id) !== item.revision" class="late"
                >版本已变化，请取消后重新勾选。</small
              >
            </div>
          </div>
          <div>
            <b>{{ duties[item.duty] }} · {{ stages[item.stage] }}</b>
            <small :class="{ late: taskDue(item, result.today) === '已逾期' }"
              >{{ item.due || '未定期限' }} {{ item.due ? taskDue(item, result.today) : '' }}</small
            >
            <small v-if="item.pendingReviews"> · {{ item.pendingReviews }} 条待处理意见</small>
          </div>
          <div>
            <b>{{ item.fileCount }} 份授权</b>
            <span class="chip" :class="{ warn: !item.admitted }">{{
              item.admitted ? '任务已开放' : item.duty === 'HANDLER' ? '待接收后开放' : '待提交后开放'
            }}</span>
          </div>
          <button @click="leave('open', item.id)">查看任务</button>
        </article>
      </template>
      <HandoverPager :page="page" :more="result.more" @turn="turn" />
    </template>
    <div class="selection" v-if="selectable && (chosen.length || result?.items.length)">
      <span role="status"
        >已选 <b>{{ chosen.length }}</b> / {{ batchLimit }} 项 · 将收回 <b>{{ grants }}</b> 份授权</span
      >
      <div class="row">
        <button :disabled="!hasDraft()" @click="discard() && clear()">清空选择</button>
        <button class="primary" :disabled="!chosen.length || busy || !result || outdated" @click="preview">
          核对清单
        </button>
      </div>
      <small role="alert" v-if="notice || outdated">{{
        notice || '勾选的任务版本已变化，请取消后重新勾选。'
      }}</small>
    </div>
  </section>
</template>
<script setup>
import { computed, onMounted, ref, watch } from 'vue'
import { stages, taskDue } from './board'
import { duties } from './team'
import { accessStates, personName, batchLimit, counterKey, operations, toggleSelection } from './handover'
import { useHandoverList } from './useHandoverList'
import HandoverPager from './HandoverPager.vue'
import HandoverReview from './HandoverReview.vue'

const props = defineProps({ me: Number, sourceId: Number, project: Object })
const emit = defineEmits(['open', 'records', 'back', 'saving', 'all-cases'])
const input = ref(''),
  keyword = ref(''),
  duty = ref('ALL'),
  operation = ref('ALL')
const chosen = ref([]),
  notice = ref(''),
  review = ref(false),
  reason = ref(''),
  target = ref(null)
const guidance = {
  ALL: '先查看分工和授权，再选择上方操作。授权包括已经开放和等待接收或提交后才会开放的材料。',
  FILES: '仅收回该账号对所选任务的全部材料授权。任务、办理说明和历史记录仍按原权限开放。',
  TRANSFER: '将所选任务中的当前分工转给新账号，同时收回原账号的任务访问和该分工的材料授权。',
  SEAL: '仅关闭该账号对已办结任务的访问。此操作不能撤销，任务仍保留办结记录和工时，后续办理需另建任务。',
}
const { result, busy, error, page, load } = useHandoverList('tasks', () => ({
  sourceId: props.sourceId,
  caseId: props.project?.id,
  keyword: keyword.value,
  duty: duty.value,
  operation: operation.value,
}))
const person = computed(() => result.value?.person || { userId: props.sourceId })
const summary = computed(() => result.value?.summary)
const selectable = computed(() => operation.value !== 'ALL')
const selected = computed(() => new Map(chosen.value.map((r) => [r.id, r.revision])))
const allSelected = computed(() => result.value?.items.every((r) => selected.value.has(r.id)))
const outdated = computed(() =>
  result.value?.items.some((r) => selected.value.has(r.id) && selected.value.get(r.id) !== r.revision),
)
const grants = computed(() => chosen.value.reduce((n, r) => n + r.fileCount, 0))
function hasDraft() {
  return !!chosen.value.length || !!reason.value.trim()
}
function discard() {
  return !hasDraft() || confirm('继续将清除本批已选任务和未提交的说明，确认继续？')
}
function clear() {
  chosen.value = []
  target.value = null
  notice.value = reason.value = ''
  review.value = false
}
function leave(action, id) {
  if (discard()) emit(action, id)
}
function toggle(rows, add) {
  try {
    chosen.value = toggleSelection(chosen.value, rows, add)
    notice.value = ''
    target.value = null
  } catch (err) {
    notice.value = err.message
  }
}
function apply(next, role, query) {
  if (!discard()) return false
  clear()
  operation.value = next
  duty.value = role
  keyword.value = input.value = query
  load()
  return true
}
function turn(n) {
  notice.value = ''
  input.value = keyword.value
  load(n)
}
function search() {
  apply(operation.value, duty.value, input.value.trim())
}
function reset() {
  apply('ALL', 'ALL', '')
}
function role(e) {
  if (!apply(operation.value, e.target.value, input.value.trim())) e.target.value = duty.value
}
function change(key) {
  if (key !== operation.value) apply(key, duty.value, keyword.value)
}
function removeCase() {
  if (!discard()) return
  clear()
  emit('all-cases')
}
function refresh() {
  if (apply(operation.value, duty.value, keyword.value)) window.scrollTo(0, 0)
}
function preview() {
  review.value = true
  window.scrollTo(0, 0)
}
function edit() {
  review.value = false
  window.scrollTo(0, 0)
}
onMounted(() => load())
watch(
  () => props.project,
  () => load(),
)
defineExpose({ hasDraft })
</script>
<style scoped>
.checklist .search select {
  max-width: 150px;
}
.checklist .action-grid button {
  font-size: 14px;
}
.checklist .access-row {
  grid-template-columns: 1.5fr 1fr 1fr auto;
}
.task-heading {
  display: flex;
  align-items: center;
  gap: 10px;
}
.task-heading strong {
  display: block;
}
.task-heading input {
  flex: 0 0 19px;
  height: 19px;
  width: 19px;
  margin: 0;
  accent-color: #08685b;
  cursor: pointer;
}
.checklist .checked {
  background: #f3faf7;
}
.selection {
  position: sticky;
  bottom: 12px;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  background: #fff;
  border: 1px solid #c6dcd6;
  border-radius: 14px;
  box-shadow: 0 5px 20px #183e3314;
  padding: 12px 16px;
  margin: 10px 0 0;
  z-index: 2;
}
.selection .row {
  margin: 0;
}
.selection small {
  flex-basis: 100%;
}
@media (max-width: 820px) {
  .checklist .access-row {
    grid-template-columns: 1fr 1fr;
  }
}
@media (max-width: 600px) {
  .checklist .access-row {
    grid-template-columns: minmax(0, 1fr);
  }
  .checklist .search select {
    max-width: none;
  }
  .selection {
    font-size: 13px;
    padding: 9px;
    bottom: calc(62px + env(safe-area-inset-bottom, 0px));
  }
  .selection button {
    font-size: 13px;
    padding: 7px 10px;
  }
}
@media (max-height: 540px) {
  .selection {
    position: static;
  }
}
</style>
