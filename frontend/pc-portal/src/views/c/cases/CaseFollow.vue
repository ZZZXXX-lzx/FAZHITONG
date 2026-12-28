<template>
  <main class="follow">
    <header>
      <div>
        <h1>单篇追踪</h1>
        <p>默认每 30 分钟检查一次库内内容和可用状态。关闭页面后仍会检查。</p>
      </div>
      <nav>
        <router-link to="/cases">案例检索</router-link><router-link to="/case-watch">检索追踪</router-link>
        <router-link to="/notifications?type=BIZ_CASE_UPDATE">变动消息</router-link>
      </nav>
    </header>
    <section class="bar">
      <strong>已关注 {{ rows.length }} / 100</strong>
      <button :disabled="busy || !rows.length" @click="checkAll">全部检查</button>
      <button :aria-pressed="timeline" @click="timeline = !timeline">
        {{ timeline ? '返回关注列表' : '变动时间线' }}
      </button>
      <label v-if="!timeline"><input v-model="only" type="checkbox" /> 只看未读（{{ unread }}）</label>
      <button :disabled="busy" @click="refresh">刷新</button>
    </section>
    <p role="status">{{ message }}</p>
    <section v-if="timeline" class="timeline">
      <h2>最近 500 条变动</h2>
      <div class="filters">
        <label
          >变动类型<select v-model="filters.kind" @change="filters.field = ''">
            <option value="">全部类型</option>
            <option v-for="(name, key) in labels" :key="key" :value="key">{{ name }}</option>
          </select></label
        >
        <label
          >变动字段<select v-model="filters.field" :disabled="!!filters.kind && filters.kind !== 'CHANGED'">
            <option value="">全部字段</option>
            <option v-for="(name, key) in fields" :key="key" :value="key">{{ name }}</option>
          </select></label
        >
        <label>开始日期<input type="date" v-model="filters.from" /></label>
        <label>结束日期<input type="date" v-model="filters.to" /></label>
      </div>
      <nav>
        <label><input type="checkbox" v-model="filters.only" />只看未读记录</label>
        <button @click="filters = {}">重置筛选</button>
        <button :disabled="!filtered.length || busy" @click="download">
          导出 CSV（{{ filtered.length }}）
        </button>
      </nav>
      <p v-if="filters.from && filters.to && filters.from > filters.to">结束日期不能早于开始日期</p>
      <p v-else-if="!busy && !failed && !filtered.length">暂无符合条件的变动记录</p>
      <article v-for="e in filtered" :key="e.id">
        <div class="bar">
          <strong>{{ labels[e.kind] }}</strong
          ><span v-if="!e.isRead" class="badge">未读</span><small>{{ date(e.foundAt) }}</small>
        </div>
        <p v-if="changes(e)">变动字段　{{ changes(e) }}</p>
        <button @click="locate(e)">查看案例 #{{ e.caseId }} 的记录</button>
      </article>
    </section>
    <template v-else>
      <p v-if="!busy && !rows.length && !failed">在案例详情中选择「关注单篇」，从关注时起记录变动。</p>
      <p v-else-if="only && !unread">暂无未读变动</p>
      <article v-for="item in visible" :key="item.id" :class="{ active: selected === item.id }">
        <div class="bar">
          <strong>{{ item.available ? item.causeName || '案例' : '暂不可用' }} #{{ item.caseId }}</strong>
          <span v-if="item.unread" class="badge">{{ item.unread }} 条未读</span>
          <small>上次检查 {{ date(item.checkedAt) }}</small>
        </div>
        <p v-if="item.available">{{ item.courtName }} {{ item.summary }}</p>
        <nav>
          <router-link v-if="item.available" :to="{ path: '/cases', query: { open: item.caseId } }"
            >案例详情</router-link
          >
          <button :disabled="busy" @click="select(item)">
            {{ selected === item.id ? '收起记录' : '变动记录' }}
          </button>
          <button :disabled="busy" @click="check(item)">立即检查</button>
          <button :disabled="busy" @click="stop(item)">取消关注</button>
        </nav>
        <div v-if="selected === item.id" class="events">
          <p v-if="!events.length && !busy && !failed">关注后尚未发现变动</p>
          <button v-if="events.some((e) => !e.isRead)" :disabled="busy" @click="read(item)">
            标记记录已读
          </button>
          <p v-for="e in events" :key="e.id">
            <small>{{ date(e.foundAt) }}</small>　{{ labels[e.kind] }}
            <b v-if="changes(e)"> · {{ changes(e) }}</b> <span v-if="!e.isRead" class="badge">未读</span>
          </p>
        </div>
      </article>
    </template>
  </main>
</template>
<script setup>
import { fields, labels, date, changes, filterEvents, changesCsv } from '@/utils/caseChanges'
import { computed, ref, watch, nextTick } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import request from '@/api/request'
const route = useRoute(),
  router = useRouter(),
  url = '/case/follow'
const rows = ref([]),
  events = ref([]),
  busy = ref(false),
  message = ref(''),
  failed = ref(false),
  only = ref(false)
const selected = computed(() => Number(route.query.follow) || 0)
const unread = computed(() => rows.value.reduce((sum, i) => sum + Number(i.unread), 0))
const visible = computed(() => (only.value ? rows.value.filter((i) => i.unread) : rows.value))
const timeline = ref(false),
  filters = ref({}),
  recent = ref([])
const filtered = computed(() => filterEvents(recent.value, filters.value))
function checkAll() {
  refresh(async () => '全部检查完成，发现 ' + (await request.post(url + '/check-all')) + ' 篇新变动')
}
function download() {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(new Blob([changesCsv(filtered.value)], { type: 'text/csv;charset=utf-8' }))
  link.download = '案例变动记录.csv'
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 1000)
}
async function locate(e) {
  only.value = false
  timeline.value = false
  await router.replace({ query: { follow: e.followId } })
  await nextTick()
  document.querySelector('.follow article.active')?.scrollIntoView({ block: 'center' })
}
let generation = 0
async function refresh(action) {
  const ticket = ++generation
  busy.value = true
  failed.value = false
  message.value = ''
  events.value = []
  try {
    const result = typeof action === 'function' ? await action() : ''
    const [list, historyList] = await Promise.all([request.get(url), request.get(url + '/timeline')])
    if (ticket !== generation) return
    recent.value = historyList
    rows.value = list
    message.value = result
    if (!selected.value) return
    if (!list.some((i) => i.id === selected.value)) {
      message.value = '这条关注已取消或不可访问'
      return
    }
    const history = await request.get(url + '/' + selected.value)
    if (ticket === generation) events.value = history
  } catch {
    if (ticket === generation) {
      failed.value = true
      message.value = '操作未完成，请刷新重试'
      recent.value = []
      rows.value = []
    }
  } finally {
    if (ticket === generation) busy.value = false
  }
}
function select(i) {
  router.replace({ query: selected.value === i.id ? {} : { follow: i.id } })
}
function check(i) {
  refresh(async () =>
    (await request.post(url + '/' + i.id + '/check')) ? '发现新变动' : '本次检查未发现新变动',
  )
}
function read(i) {
  const last = events.value[0].id
  refresh(async () => {
    await request.post(url + '/' + i.id + '/read/' + last)
    return '已标记本次展示的记录'
  })
}
async function stop(i) {
  if (!window.confirm('取消关注后会清除该篇的追踪记录，确定继续？')) return
  await refresh(async () => {
    await request.delete(url + '/' + i.id)
    return '已取消关注'
  })
  if (!failed.value && selected.value === i.id) select(i)
}
watch(
  selected,
  () => {
    only.value = false
    refresh()
  },
  { immediate: true },
)
</script>
<style scoped>
.timeline {
  margin-top: 20px;
}
.timeline h2 {
  font-size: 18px;
}
.filters {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(165px, 1fr));
  gap: 12px;
  margin-bottom: 14px;
}
.filters label {
  display: grid;
  gap: 6px;
  font-size: 14px;
}
.filters select,
.filters input {
  padding: 8px;
  border: 1px solid #b8d6cf;
  background: white;
  color: inherit;
  border-radius: 6px;
  min-width: 0;
  font: inherit;
  min-height: 40px;
}
button[aria-pressed='true'] {
  background: #00685a;
  color: white;
}

.follow {
  max-width: 1000px;
  margin: 24px auto;
  padding: 0 16px;
  color: #203b39;
  overflow-wrap: anywhere;
}
header,
.bar,
nav {
  display: flex;
  align-items: center;
  gap: 14px;
  flex-wrap: wrap;
}
header,
.bar {
  justify-content: space-between;
}
header {
  margin-bottom: 22px;
}
h1 {
  font-size: 24px;
  margin: 0;
}
p {
  line-height: 1.65;
}
article {
  padding: 18px;
  margin: 14px 0;
  background: white;
  border: 1px solid #d6e5e1;
  border-radius: 12px;
}
.active {
  border-color: #078274;
}
.events {
  border-top: 1px solid #d6e5e1;
  margin-top: 16px;
  padding-top: 12px;
}
a,
.badge,
button {
  color: #00685a;
}
.badge,
button {
  background: #e6f6f1;
  border-radius: 6px;
  padding: 6px 10px;
  border: none;
}
button {
  cursor: pointer;
  min-height: 36px;
}
button:disabled {
  opacity: 0.55;
}
small,
header p {
  color: #536b68;
}
</style>
