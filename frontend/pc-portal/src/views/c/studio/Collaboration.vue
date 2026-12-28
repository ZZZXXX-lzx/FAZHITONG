<template>
  <section>
    <h2>账号协作与审批</h2>
    <p v-if="!user.isLoggedIn">
      <router-link to="/login?redirect=/studio%3Ftab%3Dteam" target="_blank">登录</router-link>
      后可分配案件、共享研究意见、交接和逐级审批。请先保存本页工作。
    </p>
    <template v-else>
      <p>
        我的账号编号
        {{
          user.userInfo.userId
        }}。仅指定参与者能访问此记录，接收人从提交起即能阅读。审批只记录意见，不签署合同，不授予原案件的访问权限。
      </p>
      <details>
        <summary>发起协作</summary>
        <form @submit.prevent="create">
          <div class="row">
            <select v-model="kind" aria-label="协作类型">
              <option v-for="(n, k) in kinds" :key="k" :value="k">{{ n }}</option>
            </select>
            <input
              required
              v-model.trim="title"
              maxlength="120"
              placeholder="协作标题"
              aria-label="协作标题"
            />
          </div>
          <div v-for="(r, i) in [first, second]" :key="i" class="row">
            <b>{{ i ? '复核人（可选）' : '经办人' }}</b>
            <input
              v-model.number="r.id"
              type="number"
              min="1"
              :required="!i || !!r.account"
              placeholder="账号编号"
              :aria-label="'编号' + i"
            />
            <input
              v-model.trim="r.account"
              maxlength="64"
              :required="!i || !!r.id"
              placeholder="登录账号"
              :aria-label="'登录账号' + i"
            />
          </div>
          <div class="row">
            <button type="button" @click="paste(report(s, ['类案研究', '证据目录', '工时交接']))">
              填入脱敏交接清单
            </button>
            <button
              type="button"
              v-for="(c, i) in s.contracts"
              :key="i"
              @click="paste(c.name + '\n' + c.text)"
            >
              填入脱敏版 {{ c.name }}
            </button>
          </div>
          <textarea
            v-model="brief"
            rows="8"
            maxlength="30000"
            aria-label="共享内容"
            required
            placeholder="仅标题和此处文字会发送给指定账号。请核对个人信息和保密要求。"
          ></textarea>
          <p>{{ brief.length }} / 30000 字</p>
          <button :disabled="busy" class="primary">确认接收人并提交</button>
        </form>
      </details>
      <div class="row">
        <button v-if="reference" :disabled="busy" @click="clearFilters">返回全部协作</button>
        <template v-else>
          <select v-model="scope" aria-label="协作范围" :disabled="busy" @change="load(1)">
            <option v-for="(label, key) in scopes" :key="key" :value="key">{{ label }}</option>
          </select>
          <input
            v-model.trim="keyword"
            type="search"
            placeholder="按协作标题检索"
            aria-label="协作标题检索"
            maxlength="120"
            :disabled="busy"
            @keyup.enter="load(1)"
            @search="load(1)"
          />
        </template>
        <button @click="load(1)" :disabled="busy">刷新协作列表</button>
        <button :disabled="busy || page <= 1" @click="load(page - 1)">上一页</button>第 {{ page }} 页
        <button :disabled="busy || rows.length < 20" @click="load(page + 1)">下一页</button>
      </div>
      <p role="status">{{ message }}</p>
      <article v-for="r in rows" :key="r.id">
        <div class="row">
          <b>{{ r.title }}</b>{{ kinds[r.kind] }} · {{ stages[r.stage] }}
          <mark v-if="canAct(r)">待我办理</mark><button @click="view(r)" :disabled="busy">查看记录</button>
        </div>
        <small
          >发起人 #{{ r.ownerId }} · 经办人 #{{ r.firstId }}
          {{ r.secondId ? ' · 复核人 #' + r.secondId : '' }} · {{ r.updatedAt }}</small
        >
        <template v-if="opened === r.id && detail">
          <pre class="paper">{{ detail.brief }}</pre>
          <p v-for="e of detail.events" :key="e.revision">
            {{ e.createdAt }} · #{{ e.actorId }} · {{ actions[e.action] }}　{{ e.note }}
          </p>
          <template v-if="canAct(r) || (user.userInfo.userId === r.ownerId && r.stage !== 'CANCELLED')">
            <textarea
              v-model.trim="note"
              maxlength="3000"
              aria-label="办理意见"
              placeholder="填写处理结果、退回理由或撤回说明"
            ></textarea>
            <div class="row">
              <button v-if="canAct(r)" class="primary" :disabled="busy || !note" @click="decide(r, 'PASS')">
                通过并提交
              </button>
              <button v-if="canAct(r)" :disabled="busy || !note" @click="decide(r, 'RETURN')">退回</button>
              <button v-else :disabled="busy || !note" @click="decide(r, 'CANCEL')">撤回并停止共享</button>
            </div>
          </template>
        </template>
      </article>
    </template>
  </section>
</template>
<script setup>
import { ref, onMounted } from 'vue'
import { useRoute } from 'vue-router'
import { useUserStore } from '@/store/user'
import request from '@/api/request'
import { report } from './report'
import { redact } from './core'
const { s } = defineProps({ s: Object })
const user = useUserStore(),
  url = '/user/studio'
const kinds = { CASE: '案件分工', CONTRACT: '合同审批', RESEARCH: '研究复核', HANDOVER: '业务交接' }
const stages = { FIRST: '待经办', SECOND: '待复核', DONE: '已完成', RETURNED: '已退回', CANCELLED: '已撤回' }
const actions = { CREATE: '发起', PASS: '通过', RETURN: '退回', CANCEL: '撤回' }
const first = ref({}),
  second = ref({}),
  kind = ref('CASE'),
  title = ref(''),
  brief = ref(''),
  busy = ref(false)
const scopes = {
  ALL: '全部协作',
  TODO: '待我办理',
  MINE: '我发起的',
  RETURNED: '已退回',
  DONE: '已完成',
  CANCELLED: '已撤回',
}
const route = useRoute()
const key = route.query.ref
const reference = ref(
  typeof key === 'string' && /^[1-9][0-9]{0,15}$/.test(key) && Number.isSafeInteger(+key) ? key : '',
)
const scope = ref('ALL'),
  keyword = ref('')
async function clearFilters() {
  reference.value = ''
  scope.value = 'ALL'
  keyword.value = ''
  await load(1)
}
const page = ref(1),
  rows = ref([]),
  opened = ref(''),
  detail = ref(null),
  note = ref(''),
  message = ref('')
function canAct(r) {
  return (r.stage === 'FIRST' ? r.firstId : r.stage === 'SECOND' ? r.secondId : null) === user.userInfo.userId
}
function paste(value) {
  if (value.length > 30000) return alert('材料超过 30000 字，请摘录后提交')
  if (!brief.value || confirm('替换当前共享内容？')) brief.value = redact(value)
}
async function load(n) {
  busy.value = true
  opened.value = ''
  detail.value = null
  rows.value = []
  try {
    rows.value = await request.get(url, {
      params: {
        page: n,
        view: scope.value,
        ref: reference.value || undefined,
        keyword: keyword.value || undefined,
      },
    })
    page.value = n
    message.value = rows.value.length ? '' : reference.value ? '协作已撤回或不可访问' : '本页暂无协作记录'
    if (reference.value && rows.value.length) await view(rows.value[0])
  } catch {
    message.value = '读取列表失败'
  } finally {
    busy.value = false
  }
}
async function create() {
  if (
    !brief.value.trim() ||
    !title.value ||
    !confirm(
      '确认将此标题与共享内容发送给 ' +
        [first.value.account, second.value.account].filter(Boolean).join('、') +
        '？',
    )
  )
    return
  busy.value = true
  try {
    await request.post(url, {
      first: first.value,
      second: second.value.id ? second.value : null,
      title: title.value,
      brief: brief.value,
      kind: kind.value,
    })
    first.value = {}
    second.value = {}
    title.value = ''
    brief.value = ''
    await clearFilters()
  } catch {
    message.value = '提交失败，请核对接收人和内容'
  } finally {
    busy.value = false
  }
}
async function view(r) {
  busy.value = true
  detail.value = null
  note.value = ''
  try {
    const d = await request.get(url + '/' + r.id)
    if (d.revision !== r.revision) {
      opened.value = ''
      message.value = '状态已变化，请刷新协作列表'
      return
    }
    detail.value = d
    opened.value = r.id
  } catch {
    message.value = '记录不可用，请刷新'
  } finally {
    busy.value = false
  }
}
async function decide(r, action) {
  if (!confirm('确认' + actions[action] + '？意见将写入协作记录。')) return
  busy.value = true
  try {
    await request.post(url + '/' + r.id, { revision: r.revision, action, note: note.value })
    await load(page.value)
  } catch {
    message.value = '未能办理，请刷新核对状态'
  } finally {
    busy.value = false
  }
}
onMounted(() => {
  if (user.isLoggedIn) load(1)
})
</script>
