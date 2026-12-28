<template>
  <main class="follow">
    <header>
      <div>
        <h1>单篇追踪</h1>
        <p>每 30 分钟检查一次库内内容和可用状态。关闭页面后仍会检查。</p>
      </div>
      <nav>
        <router-link to="/cases">案例检索</router-link><router-link to="/case-watch">检索追踪</router-link>
        <router-link to="/notifications?type=BIZ_CASE_UPDATE">变动消息</router-link>
      </nav>
    </header>
    <section class="bar">
      <strong>已关注 {{ rows.length }} / 100</strong>
      <label><input v-model="only" type="checkbox" /> 只看未读（{{ unread }}）</label>
      <button :disabled="busy" @click="refresh">刷新</button>
    </section>
    <p role="status">{{ message }}</p>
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
          <small>{{ date(e.foundAt) }}</small
          >　{{ labels[e.kind] }} <span v-if="!e.isRead" class="badge">未读</span>
        </p>
      </div>
    </article>
  </main>
</template>
<script setup>
import { computed, ref, watch } from 'vue'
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
const labels = { CHANGED: '收录内容已更新', REMOVED: '案例暂不可用', RESTORED: '案例已恢复' }
const date = (value) => String(value).replace('T', ' ').slice(0, 19)
let generation = 0
async function refresh(action) {
  const ticket = ++generation
  busy.value = true
  failed.value = false
  message.value = ''
  events.value = []
  try {
    const result = typeof action === 'function' ? await action() : ''
    const list = await request.get(url)
    if (ticket !== generation) return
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
