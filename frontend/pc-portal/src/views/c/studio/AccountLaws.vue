<template>
  <section>
    <div class="row">
      <h2>账号订阅</h2>
      <router-link v-if="user.isLoggedIn" to="/notifications?type=BIZ_LAW">查看法规消息 ↗</router-link>
    </div>
    <p v-if="!user.isLoggedIn">
      <router-link to="/login?redirect=/studio%3Ftab%3Dlaws" target="_blank">登录</router-link>
      后可跨设备订阅，离开页面后仍会在消息中心收到更新。登录前请保存工作台资料。
    </p>
    <template v-else>
      <p>
        订阅同名法规的全部收录版本。服务器约每 30
        分钟检查一次，版本、状态、日期或条文等有变化时发送站内消息。资料补录也会触发提醒，请核对官方原文。
      </p>
      <div class="row">
        <button v-if="law" class="primary" :disabled="busy || subscribed" @click="add">
          {{ subscribed ? '账号已订阅' : '订阅到账号' }} · {{ law.title }}
        </button>
        <button :disabled="busy || !items.length" @click="check">立即检查订阅</button>
        <button :disabled="busy" @click="load">刷新列表</button>
      </div>
      <p role="status">{{ message }}</p>
      <p v-if="!busy && !items.length && !message">查询法规后，可在这里订阅。浏览器关注不会自动转入账号。</p>
      <div class="row" v-if="items.length">
        <strong>已订阅 {{ items.length }} / 50</strong>
        <button v-if="target" @click="target = ''">全部订阅</button>
        <input
          v-else
          type="search"
          v-model.trim="filter"
          placeholder="筛选已订阅的法规"
          aria-label="筛选订阅"
        />
      </div>
      <p v-if="!busy && target && !shown.length && !message">订阅已取消或当前账号无法查看。</p>
      <article v-for="x in shown" :key="x.id">
        <div class="row">
          <strong>{{ x.title }}</strong>
          <mark v-if="x.changedAt">最近变化 {{ dateText(x.changedAt) }}</mark>
        </div>
        <small>检查于 {{ dateText(x.checkedAt) }}</small>
        <details :open="!!target">
          <summary>{{ x.previousSummary ? '上次变动前后对照' : '查看收录版本' }}</summary>
          <template v-if="x.previousSummary">
            <h3>变动前</h3>
            <pre>{{ x.previousSummary }}</pre>
            <p v-if="x.summary === x.previousSummary">版本摘要相同，正文或其他收录字段有变化。</p>
          </template>
          <h3>当前收录</h3>
          <pre>{{ x.summary }}</pre>
        </details>
        <div class="row">
          <router-link v-if="x.lawId" target="_blank" :to="{ path: '/regulations', query: { law: x.lawId } }"
            >查看收录原文 ↗</router-link
          >
          <button :disabled="busy" @click="remove(x)">取消账号订阅</button>
        </div>
      </article>
    </template>
  </section>
</template>
<script setup>
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { useUserStore } from '@/store/user'
import { useAppStore } from '@/store/app'
import request from '@/api/request'
import { dateText } from '@/utils/inbox'
const props = defineProps({ law: Object, active: Boolean })
const user = useUserStore(),
  app = useAppStore()
const url = '/user/law-watch'
const refId = useRoute().query.watch
const target = ref(typeof refId === 'string' && /^[1-9][0-9]{0,15}$/.test(refId) ? refId : '')
const items = ref([]),
  filter = ref(''),
  message = ref(''),
  busy = ref(false)
const subscribed = computed(() => items.value.some((x) => x.title === props.law?.title))
const shown = computed(() =>
  items.value.filter((x) => (target.value ? String(x.id) === target.value : x.title.includes(filter.value))),
)
async function run(action) {
  if (busy.value || !user.isLoggedIn) return
  busy.value = true
  message.value = ''
  let result = ''
  try {
    if (action) result = await action()
    items.value = await request.get(url)
    message.value = result
  } catch (e) {
    message.value = result ? result + '，请刷新列表' : e.message || '操作未完成，请重试'
  } finally {
    busy.value = false
  }
}
function load() {
  return run()
}
function add() {
  const law = props.law
  if (!law) return
  return run(async () => {
    await request.post(url + '/' + law.id)
    filter.value = ''
    target.value = ''
    return '已订阅《' + law.title + '》'
  })
}
function remove(item) {
  if (!confirm('取消《' + item.title + '》的账号订阅？将停止检查并移除对照记录。')) return
  return run(async () => {
    await request.delete(url + '/' + item.id)
    target.value = ''
    return '已取消账号订阅'
  })
}
function check() {
  return run(async () => {
    const n = await request.post(url + '/check')
    app.refreshInbox()
    return '检查完成，本次发现 ' + n + ' 项新变化'
  })
}
watch(
  () => props.active,
  (v) => {
    if (v) load()
  },
)
onMounted(() => {
  if (props.active) load()
})
</script>
