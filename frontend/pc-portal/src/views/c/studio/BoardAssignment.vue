<template>
  <section class="compose">
    <div class="row">
      <h2>{{ retry ? '重新分派任务' : target ? '给案件追加任务' : '新建账号任务' }}</h2>
      <button type="button" :disabled="busy" @click="$emit('close')">取消新建</button>
    </div>
    <p>任务保存在账号下。其他账号接收前可见案件名、任务标题、账号编号和期限。请使用适合共享的简称。</p>
    <form @submit.prevent="submit">
      <fieldset :disabled="busy">
        <label v-if="!lawyer && !retry && s.tasks.length"
          >从本页任务复制
          <select v-model="selected" @change="pick">
            <option value="">手动填写</option>
            <option v-for="(t, i) in s.tasks" :value="i" :key="i">{{ i + 1 }}. {{ t.task }}</option>
          </select>
        </label>
        <p v-if="retry">
          在同一案件下新建任务，仅沿用原标题和期限。原记录保留，办理说明、材料和授权不会转移。请重新确认经办人和复核方式。
        </p>
        <p v-else-if="lawyer">
          已带入律师待办的案件名、标题和期限，请核对后再提交。原待办和团队任务分别管理，不共享当事人、备注和原案件访问权。
        </p>
        <p v-else-if="selected !== ''">
          仅复制标题、期限和补查依据，已尝试遮盖常见号码和邮箱。请核对后提交。原任务仍保留在本机，两份进度分别管理。
        </p>
        <BoardCasePicker v-if="!target" @change="form.caseId = $event" />
        <div class="row">
          <b v-if="target">#{{ target.id }}　{{ target.name }}</b>
          <label v-else-if="!form.caseId"
            >团队案件名<input required v-model="form.caseName" maxlength="120" placeholder="请使用案件简称"
          /></label>
          <label>办理期限<input type="date" v-model="form.due" min="1000-01-01" max="9999-12-31" /></label>
        </div>
        <label
          >任务标题<input v-model="form.title" maxlength="300" required placeholder="例如 核对原件与付款日期"
        /></label>
        <label
          >办理说明<textarea
            v-model="form.brief"
            rows="3"
            maxlength="10000"
            placeholder="接收后可见，复核人首次收到提交后可见"
          ></textarea>
        </label>
        <div class="row">
          <label
            >经办方式<select v-model="form.delegate">
              <option :value="false">本人经办</option>
              <option :value="true">分派给其他账号</option>
            </select></label
          >
          <label
            >复核方式<select v-model="form.external">
              <option :value="false" :disabled="form.needsReview && !form.delegate">
                {{ form.delegate ? '由我复核' : '个人任务，无需复核' }}
              </option>
              <option :value="true">指定其他账号复核</option>
            </select></label
          >
        </div>
        <template
          v-for="[key, label, visible] in [
            ['handler', '经办人', form.delegate],
            ['reviewer', '复核人', form.external],
          ]"
          :key="key"
        >
          <div class="row" v-if="visible">
            <label v-if="roster.length">
              {{ label }}团队成员
              <select v-model="form[key + 'Member']">
                <option :value="null">手动输入编号和账号</option>
                <option v-for="m in key === 'handler' ? handlers : reviewers" :key="m.id" :value="m.id">
                  {{ display(m.id) }}
                </option>
              </select>
            </label>
            <template v-if="!form[key + 'Member']">
              <label
                >{{ label }}编号<input
                  required
                  inputmode="numeric"
                  maxlength="16"
                  v-model.trim="form[key].id"
                  placeholder="工作台显示的账号编号"
              /></label>
              <label
                >{{ label }}登录账号<input
                  required
                  maxlength="64"
                  v-model.trim="form[key].account"
                  autocomplete="off"
                  placeholder="请向对方确认"
              /></label>
            </template>
          </div>
        </template>
        <p v-if="rosterError && (form.external || form.delegate)">
          暂时无法读取团队成员，可手动填写或
          <button type="button" @click="reloadRoster">重试读取</button>
        </p>
        <p v-if="form.needsReview">此项为补查任务，须由另一账号经办或复核。</p>
        <p v-if="!form.caseId">提交时新建独立案件。如需合并统计，请先选择已有团队案件。</p>
        <p role="alert" v-if="error">{{ error }}</p>
        <button class="primary">{{ form.delegate ? '确认分派' : '保存到账号' }}</button>
      </fieldset>
    </form>
  </section>
</template>
<script setup>
import { reactive, ref, watch } from 'vue'
import request from '@/api/request'
import { useUserStore } from '@/store/user'
import { redact } from './core'
import { assignment, messageOf } from './board'
import BoardCasePicker from './BoardCasePicker.vue'
import { useRoster } from './useRoster'
const { roster, handlers, reviewers, display, rosterError, reloadRoster } = useRoster()
const props = defineProps({
  s: Object,
  target: Object,
  seed: Object,
  lawyer: Boolean,
  retry: Object,
  initialDue: String,
})
const emit = defineEmits(['created', 'close'])
const user = useUserStore()
const busy = ref(false),
  error = ref(''),
  selected = ref('')
const form = reactive({
  caseId: props.target?.id,
  caseName: '',
  title: props.retry?.title || '',
  brief: '',
  due: props.retry?.due || props.initialDue || '',
  handlerMember: null,
  reviewerMember: null,
  handler: {},
  reviewer: {},
  delegate: props.lawyer || !!props.retry,
  external: false,
  needsReview: false,
})
function pick() {
  const task = props.s.tasks[selected.value]
  form.title = redact(task?.task || '')
  form.brief = redact(task?.reviewBasis || '')
  form.due = task?.due || ''
  form.needsReview = !!task?.reviewKey
  if (task && !props.target) form.caseName ||= redact(props.s.name)
  if (form.needsReview && !form.delegate) form.external = true
}
if (props.seed) {
  selected.value = props.s.tasks.indexOf(props.seed)
  if (selected.value >= 0) pick()
  else selected.value = ''
}
watch(
  () => form.delegate,
  () => {
    if (form.needsReview && !form.delegate) form.external = true
  },
)
async function submit() {
  if (busy.value) return
  error.value = ''
  try {
    const data = assignment(form, user.userInfo.userId)
    const who = [
      data.handlerMember && '经办人 ' + display(data.handlerMember),
      data.reviewerMember && '复核人 ' + display(data.reviewerMember),
      data.handler && '经办人 ' + data.handler.account + ' #' + data.handler.id,
      data.reviewer && '复核人 ' + data.reviewer.account + ' #' + data.reviewer.id,
    ]
      .filter(Boolean)
      .join('，')
    if (!confirm('确认将上述任务保存到账号' + (who ? '并分配给' + who : '') + '？不包含本地卷宗和其他任务。'))
      return
    busy.value = true
    const id = await request.post('/user/board', data, { quiet: true })
    emit('created', id)
  } catch (e) {
    error.value = messageOf(e, '提交结果未知，请刷新任务列表核对后再试')
  } finally {
    busy.value = false
  }
}
</script>
<style scoped>
fieldset {
  border: 0;
  min-width: 0;
  padding: 0;
  margin: 0;
}
label {
  display: block;
  font-size: 14px;
  font-weight: 600;
}
input,
textarea,
select {
  font-weight: 400 !important;
  margin-top: 4px;
}
.row h2 {
  margin: 0;
  flex: 1;
}
</style>
