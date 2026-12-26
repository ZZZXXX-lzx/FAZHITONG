<template>
  <div class="orders">
    <router-link v-if="received" to="/lawyer">‹ 律师工作台</router-link>
    <router-link v-else to="/mine">‹ 个人中心</router-link>
    <div class="fzt-heading">
      <div><h1>{{ received ? '收到的委托' : '我的委托' }}</h1><p>查看委托内容与办理进度</p></div>
      <div class="fzt-actions">
        <el-button @click="load()" :loading="loading">刷新</el-button>
        <el-button v-if="!received" type="primary" @click="$router.push('/lawyers')">找律师</el-button>
      </div>
    </div>
    <section v-if="awaiting" class="fzt-panel">律师资料审核通过后可以接收委托。<router-link to="/lawyer/profile">查看律师资料</router-link></section>
    <section v-else class="fzt-panel" v-loading="loading">
      <div v-if="targetId !== undefined" class="fzt-heading">
        <router-link to="/notifications">‹ 消息中心</router-link>
        <router-link :to="received ? '/lawyer/entrustments' : '/entrustments'">查看全部委托</router-link>
      </div>
      <el-radio-group v-else-if="received" v-model="filter" @change="load(1)" size="small" aria-label="委托状态">
        <el-radio-button value="">全部</el-radio-button>
        <el-radio-button v-for="(name, id) in states" :key="id" :value="String(id)">{{ name }}</el-radio-button>
      </el-radio-group>
      <p v-if="failed">加载失败，请刷新后重试</p>
      <el-empty v-else-if="!loading && !items.length" description="暂无委托" />
      <article v-for="item in items" :key="item.id">
        <div class="fzt-heading">
          <h2>{{ item.title }}</h2>
          <el-tag :type="colors[item.status] || 'info'">{{ states[item.status] || '状态待核对' }}</el-tag>
        </div>
        <p class="fzt-sub">{{ serviceTypes[item.serviceType] || item.serviceType }} · {{ format(item.createTime) }}
          · {{ received ? '委托人' : '律师' }} #{{ received ? item.userId : item.lawyerId }}
          <template v-if="item.budget != null"> · 预算 {{ item.budget }} 元</template>
        </p>
        <p class="body">{{ item.description }}</p>
        <p class="reply" v-if="item.lawyerRemark">律师留言　{{ item.lawyerRemark }}</p>
        <div class="fzt-actions">
          <span class="fzt-sub" v-if="item.acceptTime">受理于 {{ format(item.acceptTime) }}</span>
          <span class="fzt-sub" v-if="item.finishTime">完成于 {{ format(item.finishTime) }}</span>
          <el-button v-if="nextAction(item)" :type="received ? 'primary' : 'danger'" plain size="small"
            :disabled="busy !== null" :loading="busy === item.id" @click="advance(item)">{{ nextAction(item).text }}</el-button>
        </div>
      </article>
      <el-pagination v-if="total > size" background :current-page="page" :page-size="size" :total="total"
        layout="prev, pager, next" :pager-count="5" @current-change="load" />
    </section>
  </div>
</template>

<script setup>
import { computed, ref, watch, onUnmounted } from 'vue'
import { useRoute } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import { lawyerServiceApi, userApi } from '@/api'
import { useUserStore } from '@/store/user'

const props = defineProps({ received: Boolean })
const user = useUserStore()
const route = useRoute()
const targetId = computed(() => route.query.record)
const states = { 0: '待受理', 1: '已受理', 2: '办理中', 3: '已完成', 5: '已取消' }
const colors = { 0: 'warning', 1: 'primary', 2: 'primary', 3: 'success', 5: 'info' }
const serviceTypes = { CONSULT: '法律咨询', LITIGATE: '诉讼代理', REVIEW: '案件审查', DRAFT: '文书代拟', OTHER: '其他服务' }
const format = value => value?.replace('T', ' ').slice(0, 16)
const page = ref(1)
const size = 10
const total = ref(0)
const filter = ref('')
const items = ref([])
const loading = ref(true)
const awaiting = ref(false)
const failed = ref(false)
const busy = ref(null)
let generation = 0

function nextAction(item) {
  if (!props.received) return item.status === 0 ? { method: 'cancel', text: '取消委托' } : null
  return [{ method: 'accept', text: '受理委托' }, { method: 'start', text: '开始办理' }, { method: 'finish', text: '确认完成' }][item.status]
}

async function load(target = page.value) {
  const request = ++generation
  loading.value = true
  failed.value = false
  try {
    if (props.received && user.userType === 'LAWYER') {
      const info = await userApi.lawyer(user.userInfo.userId)
      if (request !== generation) return
      awaiting.value = info?.status !== 1
      if (awaiting.value) return
    }
    if (targetId.value !== undefined) {
      const id = targetId.value
      if (typeof id !== 'string' || !/^[1-9]\d*$/.test(id) || !Number.isSafeInteger(Number(id))) {
        throw new Error('委托编号无效')
      }
      const row = await lawyerServiceApi.getById(id)
      if (request !== generation) return
      if ((props.received ? row.lawyerId : row.userId) !== user.userInfo.userId) throw new Error('委托不可用')
      items.value = [row]
      total.value = page.value = 1
      return
    }
    const params = { page: target, size }
    const data = props.received
      ? await lawyerServiceApi.lawyerCases({ ...params, status: filter.value === '' ? undefined : Number(filter.value) })
      : await lawyerServiceApi.my(params)
    if (request !== generation) return
    if (target > 1 && !data.list.length) return load(1)
    items.value = data.list
    total.value = data.total
    page.value = target
  } catch {
    if (request === generation) { items.value = []; total.value = 0; failed.value = true }
  } finally { if (request === generation) loading.value = false }
}

async function advance(item) {
  const action = nextAction(item)
  if (!action || busy.value !== null) return
  const request = generation
  busy.value = item.id
  try {
    let note
    if (action.method === 'accept') {
      const response = await ElMessageBox.prompt('可向委托人留言，说明接下来的办理安排。', action.text, {
        inputPlaceholder: '留言（选填）', confirmButtonText: '确认受理', cancelButtonText: '取消',
        inputValidator: value => !value || value.length <= 500 || '留言最多 500 字',
      })
      note = response.value?.trim()
    } else {
      await ElMessageBox.confirm('请确认委托事项「' + item.title + '」', action.text, { confirmButtonText: action.text, cancelButtonText: '返回' })
    }
    if (request !== generation) return
    await lawyerServiceApi[action.method](item.id, note)
    if (request !== generation) return
    ElMessage.success('委托状态已更新')
    await load()
  } catch (error) {
    if (request === generation && error.response?.status === 409) await load()
  } finally { busy.value = null }
}
watch([() => props.received, () => user.token, targetId], () => {
  filter.value = ''
  awaiting.value = false
  items.value = []
  total.value = 0
  if (user.token) load(1)
  else generation++
}, { immediate: true })
onUnmounted(() => { ++generation })
</script>

<style scoped>
.orders { width: min(940px, calc(100% - 32px)); margin: 26px auto 44px; font-size: 14px; overflow-wrap: anywhere; }
.fzt-heading { margin-top: 12px; }
article { padding: 20px 0; }
article .fzt-heading { margin: 0 0 6px; }
article + article { border-top: 1px solid var(--line); }
article h2 { font-size: 18px; }
.body, .reply { white-space: pre-wrap; margin: 14px 0; }
.reply { background: #f0f7f4; padding: 10px 14px; border-radius: 8px; }
.el-radio-group { margin-bottom: 14px; }
</style>
