<template>
  <main class="tracking">
    <header>
      <div>
        <h1>案例追踪</h1>
        <p>保存检索条件，跟进新入库的匹配案例。</p>
      </div>
      <div class="tools">
        <router-link to="/case-follow">单篇追踪</router-link>
        <router-link to="/cases">案例检索</router-link>
        <router-link to="/notifications?type=BIZ_CASE_MATCH">追踪消息</router-link>
        <button :disabled="busy" @click="refresh">刷新</button>
      </div>
    </header>
    <section class="intro">
      <form @submit.prevent="create">
        <input
          required
          maxlength="100"
          v-model.trim="keyword"
          placeholder="输入关键词，例如房屋租赁"
          aria-label="追踪关键词"
        />
        <input required maxlength="40" v-model.trim="name" placeholder="检索名称" aria-label="追踪名称" />
        <button class="primary" :disabled="busy || !name || !keyword">保存并追踪</button>
      </form>
      <p>
        名称和条件将保存到账号，请勿填写个人隐私。每个账号最多保存 20
        组案例检索。可在案例检索页按法院、年份、来源或法条筛选，保存到账号后在这里开启追踪。
      </p>
    </section>
    <p role="status" v-if="message">{{ message }}</p>
    <p v-if="!busy && !entries.length && !message">暂无账号检索。输入关键词创建第一组追踪。</p>
    <div class="layout" v-if="entries.length">
      <aside>
        <h2>账号检索 · {{ entries.length }}</h2>
        <button
          v-for="x in entries"
          :key="x.id"
          :aria-pressed="current === x.id"
          :disabled="busy"
          @click="choose(x.id)"
        >
          <strong>{{ x.name }}</strong>
          <span>{{ x.watch ? (x.watch.unread ? x.watch.unread + ' 篇未读' : '追踪中') : '未开启' }}</span>
        </button>
      </aside>
      <section v-if="entry">
        <h2>{{ entry.name }}</h2>
        <p>{{ describe(entry.filters) }}</p>
        <div class="tools">
          <router-link :to="{ path: '/cases', query: entry.filters }">查看全部匹配案例 ↗</router-link>
          <button v-if="!selected" class="primary" :disabled="busy" @click="start">开启追踪</button>
          <template v-else>
            <button :disabled="busy" @click="check">立即检查</button>
            <button :disabled="busy" @click="stop">停止追踪</button>
          </template>
        </div>
        <p>
          约每 30 分钟检查一次。仅追踪开启后新增的站内案例，每组每轮最多收录 500
          篇，剩余部分后续检查。原有案例的修订和外链目录不在范围内。
        </p>
        <template v-if="selected">
          <div class="summary">
            <strong>新增 {{ selected.total }} 篇 · 未读 {{ selected.unread }} 篇</strong>
            <small
              >开启于 {{ dateText(selected.startedAt) }}　{{
                selected.checkedAt ? '上次检查 ' + dateText(selected.checkedAt) : '等待首次检查'
              }}</small
            >
          </div>
          <div class="tools">
            <label><input type="checkbox" v-model="unread" :disabled="busy" @change="go(1)" />只看未读</label>
            <button :disabled="busy || !unseen.length" @click="mark(unseen)">本页标为已读</button>
            <router-link
              v-if="picks.length"
              target="_blank"
              :to="{ path: '/studio', query: { example: picks.join(',') } }"
              >进入类案对比（{{ picks.length }} / 8）↗</router-link
            >
          </div>
          <p v-if="!rows.length && !busy">
            {{ unread ? '暂无未读案例' : '还没有追踪到新案例。可先查看全部匹配案例。' }}
          </p>
          <article v-for="r in rows" :key="r.id">
            <small
              >{{ dateText(r.foundAt) }} 发现 · {{ r.caseYear }} {{ r.courtName }} {{ r.causeName }}</small
            >
            <p>{{ r.excerpt || '暂无摘要，请查看案例详情' }}</p>
            <div class="tools">
              <router-link target="_blank" :to="{ path: '/cases', query: { open: r.id } }"
                >案例详情 ↗</router-link
              >
              <label
                ><input
                  type="checkbox"
                  :value="r.id"
                  v-model="picks"
                  :disabled="picks.length >= 8 && !picks.includes(r.id)"
                />选入对比</label
              >
              <button v-if="!r.seen" :disabled="busy" @click="mark([r.id])">标为已读</button
              ><small v-else>已读</small>
            </div>
          </article>
          <div class="tools" v-if="page > 1 || count > 20">
            <button :disabled="busy || page <= 1" @click="go(page - 1)">上一页</button>第 {{ page }} 页
            <button :disabled="busy || page * 20 >= count" @click="go(page + 1)">下一页</button>
          </div>
        </template>
      </section>
    </div>
  </main>
</template>
<script setup>
import { computed, ref, onMounted } from 'vue'
import { useRoute } from 'vue-router'
import { savedSearchApi } from '@/api'
import request from '@/api/request'
import { dateText } from '@/utils/inbox'
const url = '/case/watch'
const route = useRoute()
const name = ref(''),
  keyword = ref(''),
  entries = ref([]),
  current = ref(null),
  rows = ref([]),
  picks = ref([])
const busy = ref(false),
  message = ref(''),
  unread = ref(false),
  page = ref(1)
const entry = computed(() => entries.value.find((x) => x.id === current.value))
const selected = computed(() => entry.value?.watch)
const count = computed(() => (unread.value ? selected.value?.unread : selected.value?.total))
const unseen = computed(() => rows.value.filter((r) => !r.seen).map((r) => r.id))
const labels = {
  keyword: '关键词',
  causeName: '案由',
  courtName: '法院',
  caseYear: '年份',
  lawArticle: '法条',
  courtLevel: '法院层级',
  sourceType: '来源',
  sort: '排序',
}
const values = {
  BASE: '基层',
  INTERMEDIATE: '中级',
  HIGH: '高级',
  SUPREME: '最高',
  court: '最高法典型',
  guidance: '最高法指导',
  spp: '最高检典型',
  procuratorial: '最高检指导',
  reference: '入库参考',
  newest: '最新',
  oldest: '最早',
}
function describe(filters) {
  return Object.entries(filters)
    .map(([k, v]) => labels[k] + ' ' + (['sourceType', 'courtLevel', 'sort'].includes(k) ? values[v] : v))
    .join(' · ')
}
async function run(fn) {
  if (busy.value) return
  busy.value = true
  message.value = ''
  try {
    await fn()
  } catch (e) {
    rows.value = []
    message.value = e.message || '操作未完成，请刷新重试'
  } finally {
    busy.value = false
  }
}
function reset(id) {
  current.value = id
  page.value = 1
  picks.value = []
  unread.value = false
}
async function loadRows() {
  rows.value = []
  if (!selected.value) return
  page.value = Math.min(page.value, Math.max(1, Math.ceil(count.value / 20)))
  rows.value = await request.get(url + '/' + selected.value.id, {
    params: { page: page.value, unread: unread.value },
  })
}
async function load(initial = false) {
  const [list, watches] = await Promise.all([savedSearchApi.list('cases'), request.get(url)])
  entries.value = list.map((x) => ({ ...x, watch: watches.find((w) => w.searchId === x.id) }))
  if (initial && (route.query.watch || route.query.search)) {
    const item = entries.value.find((x) =>
      route.query.watch
        ? String(x.watch?.id || '') === route.query.watch
        : String(x.id) === route.query.search,
    )
    reset(item?.id)
    if (!item) message.value = '追踪已停止或当前账号无权查看。'
  } else if (!entry.value) reset(entries.value[0]?.id)
  await loadRows()
}
function refresh() {
  return run(() => load())
}
function choose(id) {
  return run(async () => {
    reset(id)
    await loadRows()
  })
}
function go(n) {
  return run(async () => {
    page.value = n
    await loadRows()
  })
}
function enable(id) {
  return request.post(url + '/search/' + id)
}
function start() {
  return run(async () => {
    await enable(current.value)
    await load()
  })
}
function create() {
  return run(async () => {
    const word = keyword.value
    await savedSearchApi.create({ kind: 'cases', name: name.value, filters: { keyword: word } })
    const items = await savedSearchApi.list('cases')
    const item = items.find((x) => x.filters.keyword === word && Object.keys(x.filters).length === 1)
    if (!item) throw Error('请刷新后从账号检索中开启追踪')
    reset(item.id)
    try {
      await enable(item.id)
    } catch {
      message.value = '检索已保存，请重新开启追踪'
    }
    name.value = keyword.value = ''
    await load()
  })
}
function check() {
  return run(async () => {
    const n = await request.post(url + '/' + selected.value.id + '/check')
    page.value = 1
    await load()
    message.value = '本次检查新增 ' + n + ' 篇'
  })
}
function stop() {
  if (!confirm('停止追踪将清除本组匹配和阅读记录。已保存的检索条件会保留。')) return
  return run(async () => {
    await request.delete(url + '/' + selected.value.id)
    reset(current.value)
    await load()
  })
}
function mark(ids) {
  return run(async () => {
    await request.post(url + '/' + selected.value.id + '/read', ids)
    await load()
  })
}
onMounted(() => run(() => load(true)))
</script>
<style scoped>
.tracking {
  width: min(1080px, calc(100% - 32px));
  margin: 30px auto 90px;
  color: #193d37;
  overflow-wrap: anywhere;
}
header,
form,
.tools,
aside button {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 12px;
}
header,
aside button {
  justify-content: space-between;
}
h1,
h2,
p {
  margin: 0 0 10px;
}
h1 {
  font-size: 26px;
}
h2 {
  font-size: 18px;
}
p,
small,
aside span {
  color: #546c67;
  line-height: 1.7;
}
p {
  font-size: 14px;
  margin-top: 10px;
}
.layout {
  display: grid;
  grid-template-columns: 260px minmax(0, 1fr);
  gap: 18px;
  align-items: start;
}
section,
aside {
  min-width: 0;
  padding: 20px;
  background: white;
  border: 1px solid #d8e7e4;
  border-radius: 14px;
}
.intro {
  margin: 20px 0;
}
form input {
  flex: 1;
  min-width: 160px;
}
button,
form input {
  font: inherit;
  background: white;
  color: inherit;
  padding: 9px 12px;
  border-radius: 8px;
  border: 1px solid #c5d9d5;
}
button,
a,
label {
  cursor: pointer;
  font-size: 14px;
}
a {
  color: #006c60;
}
button:disabled {
  opacity: 0.55;
  cursor: default;
}
button.primary {
  background: #006c60;
  color: white;
}
aside button {
  width: 100%;
  text-align: left;
  margin-top: 8px;
}
button[aria-pressed='true'],
.summary {
  background: #edf8f4;
  border-color: #008474;
}
.summary {
  padding: 14px;
  border-radius: 10px;
  margin: 15px 0;
  display: grid;
  gap: 6px;
}
article {
  border-top: 1px solid #e4eeeb;
  padding-top: 18px;
  margin-top: 18px;
}
@media (max-width: 700px) {
  .layout {
    grid-template-columns: minmax(0, 1fr);
  }
  section,
  aside {
    padding: 14px;
  }
  aside {
    max-height: 250px;
    overflow: auto;
  }
  form input {
    width: 100%;
    flex-basis: 100%;
  }
}
</style>
