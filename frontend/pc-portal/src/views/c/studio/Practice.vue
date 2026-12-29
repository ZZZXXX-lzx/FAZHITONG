<template>
  <section>
    <h2>利益冲突初筛</h2>
    <p>按姓名、公司全称匹配本次名单。部分重名和关联企业需人工排查。</p>
    <div class="row">
      <textarea
        v-model="s.parties"
        placeholder="待核查的对方当事人，每行一个"
        aria-label="对方当事人"
      ></textarea>
      <textarea v-model="s.clients" placeholder="本方及历史客户，每行一个" aria-label="客户名单"></textarea>
    </div>
    <button v-if="['LAWYER', 'ADMIN'].includes(user.userType)" @click="clients" :disabled="busy">
      读取本人客户名单
    </button>
    <p role="status">{{ message }}</p>
    <p v-if="s.parties.trim() && s.clients.trim()">
      {{
        matches.length
          ? '疑似重合，请复核：' + matches.join('、')
          : '当前名单未发现同名或包含关系，不能排除冲突。'
      }}
    </p>
  </section>
  <section>
    <h2>任务分工与交接</h2>
    <form class="row" @submit.prevent="addTask">
      <input required v-model.trim="task" placeholder="事项" aria-label="事项" />
      <input required v-model.trim="owner" placeholder="经办人" aria-label="经办人" />
      <input type="date" required v-model="due" aria-label="期限" /><button>加入清单</button>
    </form>
    <article v-for="(r, i) in s.tasks" :key="i" class="row">
      <label
        ><input type="checkbox" :checked="r.done" @change="toggleDone(r, $event.target.checked)" />
        {{ status(r) }} · {{ r.task }} · {{ r.owner }} · {{ r.due || '未定期限' }}</label
      >
      <details v-if="r.reviewKey">
        <summary>生成时依据</summary>
        {{ r.reviewBasis }}
      </details>
      <mark v-if="deadline(r, day)">{{ deadline(r, day) }}</mark>
      <button @click="removeTask(i)">移除</button>
    </article>
    <p>本清单随加密档案交接，不会自动通知其他账号。</p>
    <textarea
      v-model="s.handover"
      aria-label="交接备注"
      placeholder="交接人、材料存放位置、未办事项及接收确认"
    ></textarea>
  </section>
  <section>
    <h2>工时与费用</h2>
    <div class="row">
      <input v-model="work" placeholder="工作内容" aria-label="工作内容" />
      <button @click="timer">{{ start ? '停止计时 ' + seconds + ' 秒' : '开始计时' }}</button>
    </div>
    <form class="row" @submit.prevent="add">
      <label>日期<input required type="date" v-model="date" /></label>
      <label>分钟<input required type="number" min="1" max="1440" v-model.number="minutes" /></label>
      <label
        >元 / 小时<input required type="number" min="0" max="1000000" step="0.01" v-model.number="rate"
      /></label>
      <button :disabled="!work.trim() || !!start">记入工时</button>
    </form>
    <article v-for="(r, i) in s.hours" :key="i" class="row">
      {{ r.date }} · {{ r.work }} · {{ r.minutes }} 分钟 × {{ r.rate }} 元/小时 · ¥{{ fees([r]).toFixed(2) }}
      <label><input type="checkbox" v-model="r.paid" /> 已收</label>
      <button @click="s.hours.splice(i, 1)">移除</button>
    </article>
    <h3>合计 ¥{{ fees(s.hours).toFixed(2) }}　待收 ¥{{ fees(s.hours.filter((r) => !r.paid)).toFixed(2) }}</h3>
    <p>按分钟折算，每笔四舍五入到分。仅用于记账，未发起付款。</p>
  </section>
</template>
<script setup>
import { ref, computed, onUnmounted } from 'vue'
import { toggleDone, status, deadline } from './progress'
import { fees, conflicts } from './core'
import { consultationApi } from '@/api'
import { useUserStore } from '@/store/user'
const { s, day } = defineProps({ s: Object, day: String })
function removeTask(i) {
  if (!s.tasks[i].records?.length || confirm('移除任务会同时删除本页处理记录，确认移除？'))
    s.tasks.splice(i, 1)
}
const user = useUserStore(),
  busy = ref(false),
  message = ref('')
const matches = computed(() => conflicts(s.parties, s.clients.split(/[\n，,、;；]/)))
async function clients() {
  busy.value = true
  message.value = '载入中…'
  try {
    const names = new Set(s.clients.split('\n').filter(Boolean))
    let count = 0
    for (let page = 1; page <= 100; page++) {
      const d = await consultationApi.clientList({ lawyerId: user.userInfo.userId, page, size: 20 })
      d.list.forEach((c) => names.add(c.clientName))
      count += d.list.length
      if (count >= d.total || !d.list.length) break
    }
    s.clients = [...names].join('\n')
    message.value = '已读取 ' + count + ' 条，最多读取 2000 条'
  } catch {
    message.value = '客户读取失败，原清单未修改'
  } finally {
    busy.value = false
  }
}
const task = ref(''),
  owner = ref(''),
  due = ref(''),
  work = ref(''),
  minutes = ref(30),
  rate = ref(0)
const date = ref(new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10))
function addTask() {
  if (task.value && owner.value) {
    s.tasks.push({ task: task.value, owner: owner.value, due: due.value, done: false })
    task.value = ''
  }
}
function add() {
  s.hours.push({ date: date.value, work: work.value, minutes: minutes.value, rate: rate.value, paid: false })
  work.value = ''
}
const start = ref(0),
  seconds = ref(0)
let interval
function timer() {
  if (start.value) {
    minutes.value = Math.max(1, Math.ceil((Date.now() - start.value) / 60000))
    start.value = 0
    clearInterval(interval)
  } else {
    start.value = Date.now()
    seconds.value = 0
    interval = setInterval(() => (seconds.value = Math.floor((Date.now() - start.value) / 1000)), 1000)
  }
}
onUnmounted(() => clearInterval(interval))
</script>
