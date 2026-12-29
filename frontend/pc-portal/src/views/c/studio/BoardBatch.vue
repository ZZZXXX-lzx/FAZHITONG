<template>
  <section class="batch">
    <template v-if="!preview">
      <div class="row toolbar">
        <strong>同一案件可一次创建 1 至 30 项任务</strong>
        <button :disabled="loadingRoster" @click="reloadRoster">刷新可选成员</button>
      </div>
      <p v-if="rosterError" role="alert">成员暂时读取失败。已填写的内容已保留，请重试。</p>
      <p v-else-if="!loadingRoster && !roster.length">
        当前还没有已确认的成员。可先给自己添加任务，或返回看板，进入“团队成员”发送邀请。
      </p>
      <p>
        经办人在接收前可见案件名、标题、期限和参与人编号，请使用适合共享的简称。办理说明在接收后可见，复核人首次收到提交后可见。
      </p>
      <h3>1　选择案件</h3>
      <strong v-if="target">#{{ target.id }}　{{ target.name }}</strong>
      <template v-else>
        <BoardCasePicker @change="(_, item) => (project = item)" />
        <label v-if="!project"
          >团队案件名<input v-model="caseName" maxlength="120" placeholder="填写简称将新建案件"
        /></label>
      </template>
      <h3>2　设置默认分工</h3>
      <div class="row">
        <label
          >默认经办人<select v-model="defaults.handlerMember">
            <option :value="null">本人经办</option>
            <option
              v-if="unavailable(handlers, defaults.handlerMember)"
              :value="defaults.handlerMember"
              disabled
            >
              经办人不可用，请重选
            </option>
            <option v-for="m in handlers" :key="m.id" :value="m.id">{{ memberName(m) }}</option>
          </select></label
        >
        <label
          >默认复核人<select v-model="defaults.reviewerMember">
            <option :value="null">{{ defaults.handlerMember ? '本人复核' : '无需复核' }}</option>
            <option
              v-if="unavailable(reviewers, defaults.reviewerMember)"
              :value="defaults.reviewerMember"
              disabled
            >
              复核人不可用，请重选
            </option>
            <option
              v-for="m in reviewers"
              :key="m.id"
              :value="m.id"
              :disabled="m.id === defaults.handlerMember"
            >
              {{ memberName(m) }}
            </option>
          </select></label
        >
        <label>默认期限<input v-model="defaults.due" type="date" min="1000-01-01" max="9999-12-31" /></label>
        <button @click="applyDefaults" :disabled="!rows.length">应用到全部任务</button>
      </div>
      <small>默认分工用于新加的任务。应用到全部会覆盖表内每一项的经办、复核和期限。</small>
      <h3>3　添加任务　{{ rows.length }} / 30</h3>
      <div class="import">
        <label
          >批量粘贴标题，每行一项
          <textarea
            v-model="paste"
            rows="3"
            placeholder="整理签收记录&#10;核对证据目录与原件&#10;起草庭审提纲"
            maxlength="10000"
          ></textarea>
        </label>
        <div class="row">
          <button @click="addText" :disabled="!paste.trim()">
            加入清单（{{ splitLines(paste).length }}）
          </button>
          <button @click="append([{}])" :disabled="rows.length >= 30">添加空白任务</button>
        </div>
        <p v-if="importError" role="alert">{{ importError }}</p>
        <details v-if="s.tasks.length">
          <summary>从本页待办中选择</summary>
          <p>仅复制所选的标题、期限和补查依据。已尝试遮盖常见号码和邮箱，请逐条核对。</p>
          <div class="local">
            <label v-for="(t, i) in s.tasks" :key="i"
              ><input v-model="picked" type="checkbox" :value="i" /> {{ t.task }}　{{ t.due }}</label
            >
          </div>
          <button :disabled="!picked.length" @click="copyTasks">加入所选 {{ picked.length }} 项</button>
        </details>
      </div>
      <article v-for="(row, index) in rows" :key="row.key">
        <div class="row line">
          <b>{{ index + 1 }}</b>
          <input
            :aria-label="'任务标题 ' + (index + 1)"
            v-model="row.title"
            maxlength="300"
            placeholder="输入任务标题"
          />
          <button @click="remove(index)" :aria-label="'移除任务 ' + (index + 1)">移除</button>
        </div>
        <div class="row">
          <label
            >经办人<select v-model="row.handlerMember">
              <option :value="null">本人经办</option>
              <option v-if="unavailable(handlers, row.handlerMember)" :value="row.handlerMember" disabled>
                经办人不可用，请重选
              </option>
              <option v-for="m in handlers" :value="m.id" :key="m.id">{{ memberName(m) }}</option>
            </select></label
          >
          <label
            >复核人<select v-model="row.reviewerMember">
              <option :value="null">
                {{ row.handlerMember ? '本人复核' : row.needsReview ? '请指定复核人' : '无需复核' }}
              </option>
              <option v-if="unavailable(reviewers, row.reviewerMember)" :value="row.reviewerMember" disabled>
                复核人不可用，请重选
              </option>
              <option v-for="m in reviewers" :value="m.id" :key="m.id" :disabled="m.id === row.handlerMember">
                {{ memberName(m) }}
              </option>
            </select></label
          >
          <label>期限<input v-model="row.due" type="date" min="1000-01-01" max="9999-12-31" /></label>
        </div>
        <details :open="!!row.needsReview">
          <summary>
            办理说明{{ row.brief ? '（已填写）' : '' }}{{ row.needsReview ? ' · 补查须复核' : '' }}
          </summary>
          <textarea v-model="row.brief" :aria-label="'办理说明 ' + (index + 1)" maxlength="10000"></textarea>
        </details>
      </article>
      <div class="row toolbar">
        <span>清单共 {{ rows.length }} 项</span>
        <button class="primary" @click="review" :disabled="loadingRoster || !rows.length">
          核对分派清单
        </button>
      </div>
    </template>
    <template v-else>
      <h3>{{ project ? '追加到案件 #' + project.id : '新建案件' }}　{{ name }}</h3>
      <p>
        共 {{ preview.items.length }} 项，{{ preview.items.filter((row) => row.handlerMember).length }}
        项需要其他经办人接收。整批提交，一项失败将全部撤销。
      </p>
      <article v-for="(item, i) in preview.items" :key="i">
        <strong>{{ i + 1 }}　{{ item.title }}</strong>
        <div>
          <small
            >经办 · {{ assignee(handlers, item.handlerMember, '经办人', '本人') }}　复核 ·
            {{
              assignee(reviewers, item.reviewerMember, '复核人', item.handlerMember ? '本人' : '无需复核')
            }}　{{ item.due || '未定期限' }}</small
          >
        </div>
        <pre v-if="item.brief">{{ item.brief }}</pre>
      </article>
      <div class="row toolbar">
        <button :disabled="busy || uncertain" @click="editRows">返回修改</button>
        <button class="primary" @click="submit" :disabled="busy">
          {{ busy ? '正在提交…' : uncertain ? '按原批次重试' : '确认提交 ' + preview.items.length + ' 项' }}
        </button>
      </div>
      <small>批次编号 {{ preview.requestId }}。遇到网络中断请保留本页，按原批次重试可取回结果。</small>
    </template>
    <p v-if="error" role="alert">{{ error }}</p>
  </section>
</template>
<script setup>
import { computed, ref, reactive } from 'vue'
import request from '@/api/request'
import { redact } from './core'
import { messageOf } from './board'
import { batchKey, batchPayload, memberName, splitLines } from './team'
import { useRoster } from './useRoster'
import BoardCasePicker from './BoardCasePicker.vue'
const props = defineProps({ s: Object, target: Object })
const emit = defineEmits(['created', 'saving'])
const { roster, handlers, reviewers, reloadRoster, loadingRoster, rosterError, display } = useRoster()
const project = ref(props.target),
  caseName = ref(''),
  paste = ref(''),
  rows = ref([]),
  picked = ref([])
const defaults = reactive({ handlerMember: null, reviewerMember: null, due: '' })
const name = computed(() => project.value?.name || caseName.value.trim())
const busy = ref(false),
  error = ref(''),
  importError = ref(''),
  preview = ref(null),
  uncertain = ref(false)
let seq = 0
function unavailable(members, id) {
  return !!id && !members.some((m) => m.id === id)
}
function assignee(members, id, role, fallback) {
  if (!id) return fallback
  return unavailable(members, id) ? role + '不可用，请重选' : display(id)
}
function applyDefaults() {
  if (confirm('将所有清单项的分工和期限替换为上方默认值？'))
    rows.value.forEach((row) => Object.assign(row, defaults))
}
function append(items) {
  error.value = ''
  importError.value = ''
  if (rows.value.length + items.length > 30) {
    importError.value = '每批最多 30 项，请拆成多批添加。'
    return false
  }
  for (const item of items) rows.value.push({ title: '', brief: '', ...defaults, ...item, key: ++seq })
  return true
}
function remove(index) {
  rows.value.splice(index, 1)
  importError.value = error.value = ''
}
function addText() {
  const items = splitLines(paste.value).map((title) => ({ title }))
  if (append(items)) paste.value = ''
}
function copyTasks() {
  const items = picked.value
    .map((i) => props.s.tasks[i])
    .filter(Boolean)
    .map((t) => ({
      title: redact(t.task || ''),
      brief: redact(t.reviewBasis || ''),
      due: t.due || defaults.due,
      needsReview: !!t.reviewKey,
    }))
  if (append(items)) picked.value = []
}
function editRows() {
  preview.value = null
  error.value = ''
}
function review() {
  importError.value = error.value = ''
  try {
    if (paste.value.trim() || picked.value.length) throw Error('有尚未加入清单的内容，请先加入或清除。')
    preview.value = {
      requestId: batchKey(),
      ...batchPayload(project.value, caseName.value, rows.value, roster.value),
    }
    window.scrollTo(0, 0)
  } catch (e) {
    error.value = e.message
  }
}
async function submit() {
  if (busy.value || !preview.value) return
  busy.value = true
  emit('saving', true)
  error.value = ''
  try {
    const result = await request.post('/user/board/batch', preview.value, { quiet: true })
    emit('created', { ...result, name: name.value })
  } catch (e) {
    uncertain.value = !e.response || e.response.status >= 500 || [408, 409].includes(e.response.status)
    error.value = uncertain.value
      ? '未能确认提交结果。请按原批次重试或回看板核对，避免重复新建。'
      : messageOf(e, '分派失败，请核对清单。')
    if (!uncertain.value) await reloadRoster()
  } finally {
    busy.value = false
    emit('saving', false)
  }
}
defineExpose({
  hasDraft: () =>
    !!(paste.value.trim() || picked.value.length || rows.value.length || caseName.value.trim() || busy.value),
})
</script>
<style scoped>
.batch .toolbar {
  justify-content: space-between;
}
.batch h3 {
  margin: 24px 0 9px;
}
.batch .line b {
  flex: 0 0 28px;
  display: grid;
  place-items: center;
  border-radius: 50%;
  height: 28px;
  background: #e0f3ed;
  color: #07594f;
}
.batch .line input {
  flex: 1 1 150px;
}
.import {
  padding: 16px;
  background: #f2f8f6;
  border-radius: 12px;
  margin-bottom: 18px;
}
.import .row {
  margin: 0;
}
.local {
  display: grid;
  gap: 8px;
  max-height: 250px;
  overflow: auto;
  padding: 8px 0;
}
[role='alert'] {
  color: #9b391d;
}
.batch article details {
  border: none;
  padding: 0;
}
</style>
