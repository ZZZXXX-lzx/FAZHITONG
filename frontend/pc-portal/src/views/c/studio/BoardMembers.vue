<template>
  <section class="members">
    <div class="row toolbar">
      <div class="row">
        <button :aria-pressed="!incoming && !focus" :disabled="busy" @click="direction(false)">
          我的团队
        </button>
        <button :aria-pressed="incoming && !focus" :disabled="busy" @click="direction(true)">
          收到的邀请{{ pending ? '（' + pending + '）' : '' }}
        </button>
        <button :disabled="busy" @click="load(page)">刷新成员</button>
      </div>
      <button v-if="!editor" class="primary" :disabled="busy" @click="begin()">邀请成员</button>
    </div>
    <p>
      成员需自行确认分工。加入团队不会开放其他案件。退出或移除后，已有任务与材料仍按原授权办理。发起人可在“交接与权限”逐项核查和收回。
    </p>
    <form v-if="editor" @submit.prevent="submit" class="editor">
      <h3>{{ editor.id ? '修改成员 #' + editor.memberId : '邀请其他账号' }}</h3>
      <fieldset :disabled="busy">
        <div class="row">
          <template v-if="!editor.id">
            <label
              >成员编号<input
                v-model.trim="editor.user"
                required
                inputmode="numeric"
                maxlength="16"
                placeholder="向对方确认账号编号"
            /></label>
            <label
              >成员登录账号<input
                v-model.trim="editor.account"
                required
                maxlength="64"
                autocomplete="off"
                placeholder="请填写对方的登录名"
            /></label>
          </template>
          <label
            >成员备注<input v-model="editor.label" required maxlength="40" placeholder="仅自己可见，如陈律师"
          /></label>
          <label
            >团队分工<select v-model="editor.duty">
              <option v-for="(label, key) in duties" :key="key" :value="key">{{ label }}</option>
            </select></label
          >
        </div>
        <small v-if="editor.id">变更分工将重新请求对方确认，修改备注无需确认。</small>
        <small v-else>对方能看到你的账号编号和分工。经办和复核不能由同一账号完成。</small>
        <div class="row">
          <button class="primary">{{ editor.id ? '保存变更' : '发送邀请' }}</button>
          <button type="button" @click="editor = null">取消</button>
        </div>
      </fieldset>
    </form>
    <div class="row toolbar" v-if="focus">
      <strong>消息关联的成员记录</strong>
      <button @click="direction(incoming)" :disabled="busy">显示全部记录</button>
    </div>
    <div class="row toolbar" v-else>
      <h3>{{ incoming ? '邀请我加入的团队' : '我邀请的成员' }}</h3>
      <select aria-label="成员状态筛选" v-model="state" @change="load(1)" :disabled="busy">
        <option value="ALL">全部状态</option>
        <option value="INVITED">待确认</option>
        <option value="ACTIVE">已加入</option>
        <option value="PAST">已结束</option>
      </select>
    </div>
    <p v-if="message" :role="failed ? 'alert' : 'status'">{{ message }}</p>
    <p v-if="busy" role="status">正在同步…</p>
    <p v-else-if="!rows.length && !failed" class="blank">
      {{ incoming ? '暂无符合条件的邀请。' : '暂无符合条件的成员。可在上方发出邀请。' }}
    </p>
    <article class="member" v-for="row in rows" :key="row.id">
      <div>
        <strong>{{ incoming ? '发起人 #' + row.ownerId : memberName(row) }}</strong>
        <div>
          <small>{{ duties[row.duty] }}　·　{{ row.updatedAt }}</small>
        </div>
      </div>
      <span :class="['state', row.state]">{{ memberStates[row.state] }}</span>
      <div class="row operations" v-if="!editor">
        <template v-if="incoming && row.state === 'INVITED'">
          <button :disabled="busy" class="primary" @click="decide(row, 'ACCEPT')">接受邀请</button>
          <button :disabled="busy" @click="decide(row, 'DECLINE')">拒绝邀请</button>
        </template>
        <button v-else-if="incoming && row.state === 'ACTIVE'" :disabled="busy" @click="decide(row, 'LEAVE')">
          退出团队
        </button>
        <template v-else-if="!incoming && ['INVITED', 'ACTIVE'].includes(row.state)">
          <button :disabled="busy" @click="begin(row)">编辑成员</button>
          <button :disabled="busy" @click="decide(row, 'REMOVE')">
            {{ row.state === 'INVITED' ? '撤销邀请' : '移除成员' }}
          </button>
        </template>
        <button v-else-if="!incoming" :disabled="busy" @click="begin(null, row)">重新邀请</button>
        <button v-if="!incoming" :disabled="busy" @click="$emit('person', row, null, false)">
          查看关联任务
        </button>
        <button v-if="!incoming" :disabled="busy" @click="$emit('handover', row.memberId)">
          交接与权限
        </button>
      </div>
    </article>
    <div v-if="!focus && (page > 1 || more)" class="row">
      <button :disabled="page === 1 || busy" @click="load(page - 1)">上一页</button> 第 {{ page }} 页
      <button :disabled="!more || busy" @click="load(page + 1)">下一页</button>
    </div>
  </section>
</template>
<script setup>
import { onMounted, ref } from 'vue'
import request from '@/api/request'
import { messageOf, recipient } from './board'
import { duties, memberStates, memberName } from './team'
const props = defineProps({ initialFocus: Number, pendingCount: Number })
const emit = defineEmits(['pending', 'saving', 'person', 'handover'])
const focus = ref(props.initialFocus),
  incoming = ref(!!props.pendingCount),
  pending = ref(props.pendingCount || 0)
const page = ref(1),
  more = ref(false),
  state = ref('ALL'),
  rows = ref([]),
  busy = ref(false),
  failed = ref(false),
  message = ref('')
const editor = ref(null)
const endpoint = '/user/board/members'
function begin(current, past) {
  editor.value = current
    ? { ...current }
    : { user: past?.memberId || '', account: '', label: past?.label || '', duty: past?.duty || 'HANDLER' }
  message.value = ''
}
function direction(received) {
  incoming.value = received
  focus.value = null
  state.value = 'ALL'
  load(1)
}
async function load(n, success = '') {
  busy.value = true
  failed.value = false
  message.value = success
  try {
    const data = await request.get(endpoint, {
      params: { incoming: incoming.value, state: state.value, page: n, focus: focus.value },
      quiet: true,
    })
    rows.value = data.items
    page.value = n
    more.value = data.more
    incoming.value = data.incoming
    pending.value = data.pending
    emit('pending', data.pending)
  } catch (e) {
    rows.value = []
    failed.value = true
    message.value = success + messageOf(e, '成员读取失败，请刷新重试。')
  } finally {
    busy.value = false
  }
}
async function commit(path, payload, success) {
  if (busy.value) return
  busy.value = true
  emit('saving', true)
  try {
    await request.post(path, payload, { quiet: true })
    if (editor.value) {
      incoming.value = false
      state.value = 'ALL'
      focus.value = null
      editor.value = null
    }
    await load(1, success)
  } catch (e) {
    failed.value = true
    message.value = messageOf(e, '操作结果未知，请刷新成员后核对。')
    if (e.response?.status === 409 && editor.value?.id) {
      await load(1, '成员状态已变更，请取消编辑并重新选择。')
    }
  } finally {
    busy.value = false
    emit('saving', false)
  }
}
function submit() {
  const draft = editor.value
  const fields = { label: draft.label.trim(), duty: draft.duty }
  try {
    if (!fields.label) throw Error('请填写成员备注')
    if (draft.id) {
      return commit(
        endpoint + '/' + draft.id,
        { ...fields, action: 'EDIT', revision: draft.revision },
        '已保存成员变更。',
      )
    }
    const member = recipient({ id: draft.user, account: draft.account })
    if (!confirm('确认邀请账号 #' + member.id + ' 加入团队？分工为' + duties[fields.duty] + '。')) return
    return commit(endpoint, { member, ...fields }, '已发送邀请，等待对方确认。')
  } catch (e) {
    failed.value = true
    message.value = e.message
  }
}
function decide(row, action) {
  const prompts = {
    ACCEPT: '请确认发起人编号和分工无误。接受邀请并加入团队？',
    DECLINE: '确定拒绝本次邀请？',
    LEAVE: '确定退出团队？既有任务与授权保持不变。',
    REMOVE: '确定移除此成员或撤销邀请？既有任务与授权保持不变。',
  }
  if (!confirm(prompts[action])) return
  return commit(endpoint + '/' + row.id, { revision: row.revision, action }, '成员状态已更新。')
}
onMounted(() => load(1))
defineExpose({ hasDraft: () => !!editor.value })
</script>
<style scoped>
.members .toolbar {
  justify-content: space-between;
  margin: 0 0 12px;
}
.toolbar .row,
.toolbar h3,
.operations {
  margin: 0;
}
.members .toolbar select {
  max-width: 160px;
}
.editor,
.blank {
  background: #f1f7f5;
  padding: 16px;
  border-radius: 12px;
  margin: 14px 0;
}
.editor h3 {
  margin: 0;
}
fieldset {
  margin: 0;
  padding: 0;
  border: 0;
  min-width: 0;
}
.member {
  display: flex;
  align-items: center;
  gap: 14px;
  flex-wrap: wrap;
  min-width: 0;
}
.member > div:first-child {
  flex: 1;
  min-width: 150px;
}
.state {
  background: #f2f4f3;
  color: #546965;
  font-size: 13px;
  padding: 3px 10px;
  border-radius: 20px;
}
.ACTIVE {
  background: #e0f4ec;
  color: #056757;
}
.INVITED {
  background: #fff1da;
  color: #8c5306;
}
[role='alert'] {
  color: #993b25;
}
@media (max-width: 620px) {
  .operations {
    width: 100%;
  }
}
</style>
