<template>
  <div class="team-board">
    <router-link v-if="route.query.from === 'agenda'" :to="backToAgenda(route.query)"
      >‹ 返回我的日程</router-link
    >
    <section v-if="!user.isLoggedIn">
      <h2>团队办案</h2>
      <p>登录后可跨设备处理任务、向其他账号分派工作、复核结果和管理材料权限。仅在提交后同步所选内容。</p>
      <router-link :to="{ path: '/login', query: { redirect: boardRedirect } }">登录使用团队办案</router-link>
    </section>
    <template v-else>
      <section v-if="panel" class="overview tool-heading">
        <div class="row heading">
          <div>
            <small>团队办案　/　账号 #{{ user.userInfo.userId }}</small>
            <h2>{{ panels[panel] }}</h2>
          </div>
          <button :disabled="saving" @click="closePanel">返回看板</button>
        </div>
      </section>
      <section v-else-if="mode !== 'compose'" class="overview">
        <div class="row heading">
          <div>
            <h2>团队办案</h2>
            <small class="sync-label" :data-space="syncText('00:00:00')">
              <span>{{ syncLabel }}</span>
            </small>
          </div>
          <div class="row controls">
            <button @click="refresh()" :disabled="loading || saving">刷新看板</button>
            <button v-if="!selected && mode !== 'detail'" class="primary" @click="compose()">新建任务</button>
            <button
              v-if="selected && mode === 'tasks' && selected.ownerId === user.userInfo.userId"
              class="primary"
              @click="compose(selected)"
            >
              追加任务
            </button>
          </div>
        </div>
        <template v-if="mode !== 'detail'">
          <p>仅统计本账号可见的任务。期限按北京时间计算，临期和逾期提醒会发送到站内消息。</p>
          <div class="row switcher">
            <button :aria-pressed="mode === 'tasks'" @click="switchView('tasks')">按任务看</button>
            <button :aria-pressed="mode === 'cases'" @click="switchView('cases')">按案件看</button>
            <button v-if="selected" @click="switchView('cases')">返回案件列表</button>
            <span class="tool-divider"></span>
            <button v-for="(label, key) in panels" :key="key" @click="showPanel(key)">
              {{ label }}<span v-if="key === 'members' && pending" class="team-count">{{ pending }}</span>
            </button>
          </div>
          <h3 v-if="selected">{{ selected.name }} · 案件 #{{ selected.id }}</h3>
          <div v-if="person" class="row person-filter">
            <strong
              >我发起的案件 ·
              {{ person.label || (person.id === user.userInfo.userId ? '本人' : '协作账号') }} #{{
                person.id
              }}</strong
            >
            <label><input type="checkbox" v-model="pendingOnly" @change="reset" /> 仅当前待办</label>
            <button @click="clearPerson">清除成员筛选</button>
          </div>
          <div v-if="mode === 'tasks' && stats" class="figures">
            <button
              v-for="[key, label, field] in counters"
              :key="key"
              @click="filter(key)"
              :aria-pressed="view === key"
            >
              <span>{{ label }}</span><strong>{{ stats[field] }}</strong>
            </button>
          </div>
          <form class="row search" @submit.prevent="search">
            <input
              type="search"
              v-model="input"
              maxlength="120"
              :placeholder="mode === 'cases' ? '按案件名检索' : '检索任务标题或案件名'"
              aria-label="团队检索"
              @search="search"
            />
            <select v-if="mode === 'tasks'" v-model="view" aria-label="任务筛选" @change="filter(view)">
              <option v-for="(label, key) in views" :key="key" :value="key">{{ label }}</option>
            </select>
            <label v-else><input type="checkbox" v-model="mine" @change="search" /> 我发起的案件</label>
            <button>检索</button><button type="button" @click="reset">重置</button>
          </form>
          <small v-if="mode === 'tasks' && stats"
            >当前{{ keyword ? '检索' : '' }}范围共 {{ stats.cases }} 件案件 · 有效任务办结率
            {{ progressText(stats) }}，已撤回和拒收 {{ stats.closed }} 项。</small
          >
          <BoardProgress
            v-if="selected && selected.ownerId === user.userInfo.userId"
            :key="selected.id"
            :project="selected"
            :tick="historyKey"
            :active="active"
          />
          <details
            v-if="selected && stats?.total"
            class="history"
            :open="historyOpen"
            @toggle="historyOpen = $event.target.open"
          >
            <summary>案件操作记录</summary>
            <BoardHistory v-if="historyOpen" :case-id="selected.id" :tick="historyKey" />
          </details>
        </template>
      </section>
      <p v-if="message" :role="failure ? 'alert' : 'status'" class="banner">{{ message }}</p>
      <BoardMembers
        v-if="panel === 'members'"
        ref="tool"
        :key="memberFocus"
        :initial-focus="memberFocus"
        :pending-count="pending"
        @pending="pending = $event"
        @handover="startHandover"
        @person="viewPerson"
        @saving="saving = $event"
      />
      <BoardBatch
        v-else-if="panel === 'batch'"
        ref="tool"
        :s="s"
        :target="owned"
        @created="batchCreated"
        @saving="saving = $event"
      />
      <BoardWorkload
        v-else-if="panel === 'workload'"
        ref="tool"
        :target="owned"
        @choose="viewCase"
        @person="viewPerson"
        @handover="startHandover"
      />
      <BoardHandover
        v-else-if="panel === 'handover'"
        ref="tool"
        :key="user.userInfo.userId + '-' + memberFocus"
        :me="user.userInfo.userId"
        :initial-account="memberFocus"
        :target="handoverCase"
        @open="openTask"
        @saving="saving = $event"
      />
      <BoardAssignment
        v-else-if="mode === 'compose'"
        :s="s"
        :target="target"
        :key="draftId"
        :seed="seed"
        :retry="retry"
        :initial-due="initialDue"
        @created="created"
        @close="back"
      />
      <template v-else-if="mode === 'detail'">
        <BoardDetail
          v-if="task"
          ref="detail"
          :key="task.id"
          :task="task"
          :today="today"
          :active="active"
          :s="s"
          :refreshing="loading"
          @back="leaveDetail"
          @refresh="refresh()"
          @declined="declined"
          @reassign="compose({ id: task.caseId, name: task.caseName }, null, task)"
          @saving="saving = $event"
        />
        <section v-else>
          <p v-if="loading">正在读取任务…</p>
          <button @click="back">返回看板</button>
        </section>
      </template>
      <template v-else>
        <section v-if="!rows.length" class="empty">
          <h3>
            {{
              loading
                ? '读取中…'
                : failure
                  ? '暂时无法读取'
                  : '当前没有符合条件的' + (mode === 'cases' ? '案件' : '任务')
            }}
          </h3>
          <p v-if="!loading && !failure">
            可新建个人任务或分派给其他账号。已有案件请在“按案件看”中追加任务。
          </p>
        </section>
        <div v-else-if="mode === 'cases'" class="groups">
          <section v-for="c in rows" :key="c.id">
            <small>案件 #{{ c.id }} · 发起人 #{{ c.ownerId }}</small>
            <h3>{{ c.name }}</h3>
            <div class="row">
              <b>{{ progressText(c) }}</b><span>已办结 {{ c.done }} / {{ c.total - c.closed }}</span>
            </div>
            <progress
              :aria-label="c.name + ' 办结进度'"
              :max="c.total - c.closed || 1"
              :value="c.done"
            ></progress>
            <p>待我处理 {{ c.todo }}　待复核 {{ c.review }}　逾期 {{ c.late }}</p>
            <div class="row">
              <button class="primary" @click="choose(c)">查看案件</button>
              <button v-if="c.ownerId === user.userInfo.userId" @click="compose(c)">追加任务</button>
            </div>
          </section>
        </div>
        <section v-else class="tasks">
          <article v-for="t in rows" :key="t.id">
            <div class="main">
              <small>{{ t.caseName }} · 任务 #{{ t.id }}</small>
              <h3>{{ t.title }}</h3>
              <small
                >经办 #{{ t.handlerId }}　{{ t.reviewerId ? '复核 #' + t.reviewerId : '个人任务' }}　{{
                  t.due ? '期限 ' + t.due : '未定期限'
                }}</small
              >
            </div>
            <div class="row flags">
              <span :class="['pill', t.stage]">{{ stages[t.stage] }}</span>
              <mark v-if="t.pendingReviews && !isClosed(t)">{{ t.pendingReviews }} 条意见待处理</mark>
              <mark v-if="t.due && taskDue(t, today)">{{ taskDue(t, today) }}</mark>
              <button @click="openTask(t.id)">查看任务</button>
            </div>
          </article>
        </section>
        <div class="row pager" v-if="page > 1 || more">
          <button :disabled="loading || page === 1" @click="go(page - 1)">上一页</button>第 {{ page }} 页
          <button :disabled="loading || !more" @click="go(page + 1)">下一页</button>
        </div>
      </template>
    </template>
  </div>
</template>

<script setup>
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { useUserStore } from '@/store/user'
import { backToAgenda } from '@/utils/agenda'
import request from '@/api/request'
import { actorId, stages, progressText, taskDue, messageOf, isClosed } from './board'
import BoardAssignment from './BoardAssignment.vue'
import BoardDetail from './BoardDetail.vue'
import BoardHistory from './BoardHistory.vue'
import BoardProgress from './BoardProgress.vue'
import BoardMembers from './BoardMembers.vue'
import BoardBatch from './BoardBatch.vue'
import BoardWorkload from './BoardWorkload.vue'
import BoardHandover from './BoardHandover.vue'
const props = defineProps({ s: Object, active: Boolean, source: Object })
const route = useRoute(),
  user = useUserStore()
const counters = [
  ['ALL', '全部', 'total'],
  ['TODO', '待我处理', 'todo'],
  ['REVIEW', '待复核', 'review'],
  ['SOON', '三天内到期', 'soon'],
  ['LATE', '已逾期', 'late'],
  ['DONE', '已办结', 'done'],
]
const views = {
  ALL: '全部任务',
  TODO: '待我处理',
  MINE: '我发起的',
  OFFERED: '待接收',
  ACTIVE: '办理中',
  RETURNED: '已退回',
  ISSUES: '有待处理的复核意见',
  REVIEW: '待复核',
  SOON: '今日及未来三天到期',
  LATE: '已逾期',
  DONE: '已办结',
  CLOSED: '已撤回或拒收',
}
const mode = ref('tasks'),
  view = ref('ALL'),
  input = ref(''),
  keyword = ref(''),
  mine = ref(false),
  selected = ref(null),
  person = ref(null),
  pendingOnly = ref(false)
const seed = ref(null),
  initialDue = ref(''),
  draftId = ref(0),
  retry = ref(null),
  target = ref(null),
  rows = ref([]),
  page = ref(1),
  more = ref(false),
  stats = ref(null)
const activeId = ref(null),
  task = ref(null),
  detail = ref()
const today = ref(''),
  loading = ref(false),
  message = ref(''),
  failure = ref(false),
  sync = ref(''),
  saving = ref(false),
  historyKey = ref(0),
  historyOpen = ref(false)
const link = computed(() => actorId(route.query.task))
const panels = { members: '团队成员', batch: '批量分派', workload: '工作量统计', handover: '交接与权限' }
const handoverCase = ref(null)
const panel = ref(''),
  tool = ref(),
  pending = ref(0),
  memberFocus = ref(null)
const linkedPanel = computed(() =>
  typeof route.query.panel === 'string' && Object.hasOwn(panels, route.query.panel) ? route.query.panel : '',
)
const linkedMember = computed(() => actorId(route.query.member))
const boardRedirect = computed(() => {
  const path = '/studio?tab=board'
  if (link.value) return path + '&task=' + link.value
  if (!linkedPanel.value) return path
  return path + '&panel=' + linkedPanel.value + (linkedMember.value ? '&member=' + linkedMember.value : '')
})
const owned = computed(() => (selected.value?.ownerId === user.userInfo.userId ? selected.value : null))
let lastPanelLink = ''
function startHandover(account, project = owned.value) {
  showPanel('handover', account, project)
}
function showPanel(name, focus = null, project = owned.value) {
  resetRequest()
  handoverCase.value = name === 'handover' ? project : null
  panel.value = name
  memberFocus.value = focus
  window.scrollTo(0, 0)
}
function closePanel() {
  if (saving.value || (tool.value?.hasDraft?.() && !confirm('离开将放弃尚未提交的内容，确认继续？'))) return
  panel.value = ''
  refresh()
  window.scrollTo(0, 0)
}
function viewPerson(row, project = null, only = true) {
  panel.value = ''
  historyOpen.value = false
  mode.value = 'tasks'
  selected.value = project ? { id: project.id, name: project.name, ownerId: user.userInfo.userId } : null
  person.value = { id: row.userId || row.memberId, label: row.label }
  pendingOnly.value = only
  reset()
  window.scrollTo(0, 0)
}
function clearPerson() {
  person.value = null
  reset()
}
function viewCase(item) {
  panel.value = ''
  choose({ id: item.id, name: item.name, ownerId: user.userInfo.userId })
  window.scrollTo(0, 0)
}
function batchCreated(result) {
  viewCase({ id: result.caseId, name: result.name })
  message.value =
    (result.replayed ? '已核对原批次，未重复创建。' : '分派成功。') +
    '本批共 ' +
    result.taskIds.length +
    ' 项任务。'
}
const syncText = (time, status) =>
  '我的编号 #' + user.userInfo.userId + '　' + (status || '最近同步 ' + time + ' · 打开时每 15 秒刷新')
const syncLabel = computed(() => {
  if (loading.value) return syncText(null, '同步中…')
  if (failure.value) return syncText(null, '同步失败')
  return syncText(sync.value, sync.value ? '' : '账号任务')
})
let epoch = 0,
  timer,
  lastMode = 'tasks',
  handledLink = null,
  handledCreation = false,
  handledSource
const endpoint = '/user/board'
function resetRequest() {
  historyOpen.value = false
  epoch++
  loading.value = false
  failure.value = false
  message.value = ''
}
async function refresh(background = false) {
  if (!props.active || !user.isLoggedIn || mode.value === 'compose' || panel.value) return
  if (background && (loading.value || saving.value || document.hidden)) return
  const seq = ++epoch
  loading.value = true
  if (failure.value || !background) message.value = ''
  failure.value = false
  try {
    const params = { page: page.value, keyword: keyword.value || undefined }
    const showCases = mode.value === 'cases',
      showDetail = mode.value === 'detail'
    if (showCases) params.mine = mine.value
    else if (!showDetail) {
      params.view = view.value
      params.caseId = selected.value?.id
      if (person.value) {
        params.memberId = person.value.id
        params.pendingOnly = pendingOnly.value
      }
    }
    const data = showDetail
      ? await request.get(endpoint + '/' + activeId.value, { quiet: true })
      : await request.post(endpoint + '/search', { ...params, cases: showCases }, { quiet: true })
    if (seq !== epoch) return
    if (showDetail) {
      task.value = data
    } else {
      rows.value = data.items
      stats.value = data.stats
      if (data.stats) pending.value = data.stats.teamPending || 0
      more.value = data.more
      if (selected.value && !person.value && !keyword.value && !data.stats?.total) {
        switchView('cases')
        message.value = '此案已没有可见任务。'
        return
      }
      historyKey.value++
    }
    today.value =
      data.today || new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Shanghai' }).format(new Date())
    sync.value = new Date().toLocaleTimeString('zh-CN')
  } catch (e) {
    if (seq !== epoch) return
    failure.value = true
    const denied = [401, 403, 404].includes(e.response?.status)
    if (denied) {
      task.value = null
      rows.value = []
      stats.value = null
    }
    message.value = messageOf(e, '暂时无法同步，当前数据可能已过期，请刷新重试。')
  } finally {
    if (seq === epoch) loading.value = false
  }
}
function go(n) {
  page.value = n
  rows.value = []
  more.value = false
  refresh()
}
function filter(key) {
  view.value = key
  go(1)
}
function search() {
  keyword.value = input.value.trim()
  go(1)
}
function reset() {
  keyword.value = input.value = ''
  stats.value = null
  mine.value = false
  filter('ALL')
}
function switchView(name) {
  person.value = null
  historyOpen.value = false
  mode.value = name
  selected.value = null
  reset()
}
function choose(c) {
  person.value = null
  historyOpen.value = false
  mode.value = 'tasks'
  selected.value = c
  reset()
}
function compose(c = null, source = null, previous = null, day = '') {
  panel.value = ''
  initialDue.value = day
  draftId.value++
  retry.value = previous ? { title: previous.title, due: previous.due } : null
  resetRequest()
  if (mode.value === 'cases' || mode.value === 'tasks') lastMode = mode.value
  target.value = c
  seed.value = source
  mode.value = 'compose'
  window.scrollTo(0, 0)
}
function openTask(id) {
  panel.value = ''
  resetRequest()
  if (mode.value === 'tasks' || mode.value === 'cases') lastMode = mode.value
  task.value = null
  activeId.value = id
  mode.value = 'detail'
  window.scrollTo(0, 0)
  refresh()
}
function created(id) {
  openTask(id)
}
function back() {
  resetRequest()
  mode.value = lastMode
  task.value = null
  activeId.value = null
  go(page.value)
  window.scrollTo(0, 0)
}
function leaveDetail() {
  if (!detail.value?.hasDraft() || confirm('离开将放弃未提交的意见或材料，确认继续？')) back()
}
function declined() {
  back()
  message.value = '已拒收任务。'
}
function enter() {
  if (!props.active) {
    resetRequest()
    return
  }
  if (!linkedPanel.value) lastPanelLink = ''
  if (!link.value) handledLink = null
  if (props.source && props.source !== handledSource) {
    handledSource = props.source
    compose(null, props.source.task)
  } else if (link.value && link.value !== handledLink) {
    handledLink = link.value
    openTask(link.value)
  } else if (linkedPanel.value && !link.value && lastPanelLink !== linkedPanel.value + linkedMember.value) {
    lastPanelLink = linkedPanel.value + linkedMember.value
    if (mode.value === 'detail' || mode.value === 'compose') {
      mode.value = 'tasks'
      task.value = null
      activeId.value = null
    }
    showPanel(linkedPanel.value, linkedMember.value)
  } else if (!handledCreation && route.query.from === 'agenda' && route.query.newTask === '1') {
    handledCreation = true
    compose(null, null, null, backToAgenda(route.query).query.day)
  } else refresh()
}
const check = () => refresh(true)
watch([() => props.active, link, linkedPanel, linkedMember, () => props.source], enter, { immediate: true })
onMounted(() => {
  timer = setInterval(check, 15000)
  window.addEventListener('focus', check)
  document.addEventListener('visibilitychange', check)
})
onUnmounted(() => {
  epoch++
  clearInterval(timer)
  window.removeEventListener('focus', check)
  document.removeEventListener('visibilitychange', check)
})
defineExpose({
  hasDraft: () =>
    saving.value || mode.value === 'compose' || detail.value?.hasDraft() || tool.value?.hasDraft?.(),
})
</script>

<style scoped>
.person-filter {
  margin: 14px 0;
  padding: 10px 14px;
  border-radius: 10px;
  background: #eaf6f2;
}
.person-filter strong {
  margin-right: auto;
  overflow-wrap: anywhere;
}
.person-filter label {
  cursor: pointer;
}
/* Keep the target under the pointer between touch-down and release, even on a narrow screen. */
.sync-label {
  display: grid;
  font-variant-numeric: tabular-nums;
}
.sync-label::before,
.sync-label span {
  grid-area: 1 / 1;
}
.sync-label::before {
  content: attr(data-space);
  visibility: hidden;
  user-select: none;
}
.switcher button {
  position: relative;
}
.team-count {
  position: absolute;
  top: -8px;
  right: -5px;
  font-size: 12px;
  border-radius: 20px;
  padding: 0 7px;
  background: #fcebd4;
  color: #8b4b08;
}
.tool-divider {
  width: 1px;
  height: 24px;
  background: #c7d9d5;
}
.tool-heading h2 {
  margin-top: 2px;
}
@media (max-width: 660px) {
  .tool-divider {
    display: none;
  }
}
.heading,
.pager {
  justify-content: space-between;
}
.overview h2,
.heading,
.controls {
  margin: 0;
}
.switcher {
  padding-top: 10px;
  border-top: 1px solid #e0ebe7;
}
.figures {
  display: grid;
  grid-template-columns: repeat(6, 1fr);
  gap: 8px;
  margin: 14px 0;
}
.figures button {
  display: grid;
  gap: 5px;
  font-size: 13px;
  text-align: left;
  background: #f2f7f5;
  padding: 12px 14px;
  border-color: transparent;
}
.figures button[aria-pressed='true'] {
  background: #076457;
}
.figures strong {
  font-size: 24px;
  line-height: 1.1;
  font-variant-numeric: tabular-nums;
}
.figures button:nth-child(5):not([aria-pressed='true']) strong {
  color: #a54c21;
}
.search input[type='search'] {
  flex: 2 1 240px;
}
.banner,
.empty {
  background: #f0f7f5;
  padding: 12px 18px;
  border-radius: 10px;
}
.banner[role='alert'] {
  background: #fff0da;
  color: #824815;
}
.groups {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 300px), 1fr));
  gap: 12px;
}
.groups section {
  margin: 0;
}
.groups h3,
.tasks h3 {
  margin: 2px 0;
  font-size: 17px;
}
.groups progress {
  width: 100%;
  height: 10px;
  accent-color: #087662;
}
.groups .row {
  margin: 10px 0 0;
}
.tasks article {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
  padding: 16px 0;
}
.tasks article:first-child {
  border-top: none;
  padding-top: 0;
}
.tasks article:last-child {
  padding-bottom: 0;
}
.main {
  flex: 1 1 245px;
  min-width: 0;
}
.flags {
  margin: 0;
}
.flags .pill,
.flags mark {
  font-size: 13px;
  padding: 4px 9px;
  border-radius: 6px;
}
.pill {
  background: #eaf4f0;
  color: #07594f;
}
.pill.OFFERED,
.pill.REVIEW {
  background: #e6f0fb;
  color: #264f79;
}
.pill.RETURNED {
  background: #fce9df;
  color: #8f380e;
}
.pill.DECLINED,
.pill.CANCELLED {
  background: #f2f2f0;
  color: #645d54;
}
.history {
  margin-top: 12px;
}
@media (max-width: 700px) {
  .figures {
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 5px;
  }
  .figures button {
    padding: 10px 7px;
    font-size: 12px;
  }
  .flags {
    width: 100%;
  }
  .flags button {
    margin-left: auto;
  }
}
</style>
