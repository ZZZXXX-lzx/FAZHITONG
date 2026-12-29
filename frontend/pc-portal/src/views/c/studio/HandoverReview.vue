<template>
  <section class="handover review">
    <div class="row top">
      <div>
        <h3>核对清单 · {{ operations[operation] }}</h3>
        <small>原账号　{{ personName(person) }}</small>
      </div>
      <button :disabled="busy" @click="back">返回修改</button>
    </div>
    <div class="impact explain" :class="{ warn: operation === 'SEAL' }">
      <strong>{{ rows.length }} 项任务 · {{ cases }} 件案件 · 收回 {{ grants }} 份材料授权</strong>
      <p v-if="transfer">
        原账号将失去所选任务的访问权限。接手人可在任务开放后查看办理说明、复核意见和共享历史，不继承原分工的材料授权。请检查历史中是否有敏感内容。
      </p>
      <p v-else-if="operation === 'FILES'">
        所选任务中，该账号已开放和待开放的材料授权都会收回。办理说明、任务和共享历史仍按原权限开放。
      </p>
      <p v-else>
        仅关闭该账号对所选任务及材料的访问，保留办结记录与历史工时。关闭后无法恢复该账号的访问，任务也不能重新办理。
      </p>
      <small>其他参与人的材料授权不变。已保存的副本无法远程收回。</small>
    </div>
    <form @submit.prevent="submit">
      <fieldset :disabled="busy || !!retry">
        <template v-if="transfer">
          <label
            >接手账号
            <select v-model="target" required :disabled="loadingRoster" @change="confirmed = false">
              <option :value="null" disabled>请选择接手人</option>
              <option v-for="entry in options" :value="entry.memberId" :key="entry.memberId">
                {{ memberName(entry) }} · {{ duties[entry.duty] }}
              </option>
            </select>
          </label>
          <div class="row">
            <small v-if="loadingRoster">正在核对团队分工…</small>
            <small v-else-if="rosterError" role="alert">成员列表加载失败，暂时只能核对本人能否接手。</small>
            <small v-else-if="!options.length" role="alert"
              >没有可接手整批任务的账号。请按分工拆分任务，或先邀请合适的成员。</small
            >
            <small v-else
              >仅列出能接手整批任务的本人或已确认成员。每项任务的经办和复核须由不同账号担任。</small
            >
            <button type="button" :disabled="loadingRoster" @click="reload">刷新接手人</button>
          </div>
          <div class="explain">
            <div v-if="hasHandler">
              更换经办人后，其他账号须先接收任务，本人接手则直接办理。原待复核任务需要重新提交，未解决的意见会保留。
            </div>
            <div v-if="hasReviewer">更换复核人后，待复核任务立即开放，其他任务需等经办人提交后开放。</div>
          </div>
        </template>
        <div class="lines" role="region" aria-label="本批明细" tabindex="0">
          <article v-for="r in rows" :key="r.id">
            <small>{{ r.caseName }} · 任务 #{{ r.id }} · 版本 {{ r.revision }}</small>
            <strong>{{ r.title }}</strong>
            <small
              >{{ duties[r.duty] }} · {{ stages[r.stage] }} · 收回授权 {{ r.fileCount }} 份
              <template v-if="r.pendingReviews">· 待处理意见 {{ r.pendingReviews }} 条</template></small
            >
          </article>
        </div>
        <label
          >操作原因（仅本人可见）
          <textarea
            v-model="reason"
            required
            rows="3"
            maxlength="300"
            placeholder="填写本次操作原因，请勿填写材料正文或无关个人信息"
          ></textarea>
        </label>
        <label class="confirm">
          <input type="checkbox" v-model="confirmed" />
          <span
            >我已核对以上 {{ rows.length }} 项任务，确认{{ operations[operation]
            }}<template v-if="receiver">给 {{ memberName(receiver) }}</template
            >。</span
          >
        </label>
      </fieldset>
      <div v-if="message" role="alert" class="explain">{{ message }}</div>
      <div class="row">
        <button v-if="retry" type="button" class="primary" :disabled="busy" @click="submit">
          {{ busy ? '正在核对…' : '核对并重试原批次' }}
        </button>
        <button v-else-if="stale" type="button" @click="$emit('refresh')">刷新并重新选择</button>
        <button v-else class="primary" :disabled="busy || !ready">
          {{ busy ? '正在提交…' : '确认' + operations[operation] }}
        </button>
        <small>提交前会核对每项任务版本。如有冲突，整批不作更改。</small>
      </div>
    </form>
  </section>
</template>
<script setup>
import { computed, ref, onBeforeUnmount } from 'vue'
import request from '@/api/request'
import { messageOf, stages } from './board'
import { batchKey, duties, memberName } from './team'
import { handoverPayload, operations, personName, receivers } from './handover'
import { useRoster } from './useRoster'
import { endpoint } from './useHandoverList'

const props = defineProps({ rows: Array, sourceId: Number, me: Number, person: Object, operation: String })
const emit = defineEmits(['saving', 'submitted', 'back', 'refresh'])
const target = defineModel('target'),
  reason = defineModel('reason')
const transfer = props.operation === 'TRANSFER'
const { roster, loadingRoster, rosterError, reloadRoster } = useRoster(transfer)
const options = computed(() => receivers(props.me, props.sourceId, roster.value, props.rows))
const receiver = computed(() => options.value.find((r) => r.memberId === target.value))
const cases = computed(() => new Set(props.rows.map((r) => r.caseId)).size)
const grants = computed(() => props.rows.reduce((n, r) => n + r.fileCount, 0))
const hasHandler = computed(() => props.rows.some((r) => r.duty === 'HANDLER'))
const hasReviewer = computed(() => props.rows.some((r) => r.duty === 'REVIEWER'))
const confirmed = ref(false),
  busy = ref(false),
  retry = ref(null),
  stale = ref(false),
  message = ref('')
const ready = computed(
  () => confirmed.value && !!reason.value.trim() && (!transfer || (!loadingRoster.value && receiver.value)),
)
function reload() {
  target.value = null
  confirmed.value = false
  reloadRoster()
}
function back() {
  if (!retry.value || confirm('本批结果尚未核实。返回后请先查阅交接记录再操作，确认返回？')) emit('back')
}
let disposed = false
onBeforeUnmount(() => {
  disposed = true
  if (busy.value) emit('saving', false)
})
async function submit() {
  if (busy.value || stale.value || (!retry.value && !ready.value)) return
  let payload = retry.value
  message.value = ''
  if (!payload) {
    try {
      payload = handoverPayload(
        {
          ...props,
          options: options.value,
          target: target.value,
          reason: reason.value,
          confirmed: confirmed.value,
        },
        batchKey(),
      )
    } catch (e) {
      message.value = e.message
      return
    }
  }
  busy.value = true
  emit('saving', true)
  try {
    const receipt = await request.post(endpoint, payload, { quiet: true })
    if (!disposed) emit('submitted', receipt)
  } catch (e) {
    if (disposed) return
    if ([400, 401, 403, 404, 409, 422].includes(e.response?.status)) {
      retry.value = null
      stale.value = true
      confirmed.value = false
      message.value = messageOf(e, '提交未完成，请刷新后重新核对任务和接手人。')
    } else {
      retry.value = payload
      message.value = '未收到明确结果。请使用原批次核对并重试。已经成功的操作不会重复执行。'
    }
  } finally {
    busy.value = false
    if (!disposed) emit('saving', false)
  }
}
</script>
<style scoped>
.review fieldset {
  border: 0;
  min-width: 0;
  padding: 0;
  margin: 14px 0;
}
.review .lines {
  max-height: min(42vh, 420px);
  overflow: auto;
  border: 1px solid #d7e5e1;
  border-radius: 10px;
  padding: 0 14px;
  margin: 16px 0;
}
.lines article:first-child {
  border-top: 0;
}
.review .lines strong {
  display: block;
}
.review .impact p {
  margin: 4px 0;
}
.review .row small {
  flex: 1 1 200px;
}
.review select {
  margin-top: 6px;
}
.review .confirm {
  display: flex;
  align-items: flex-start;
  gap: 8px;
}
.review input[type='checkbox'] {
  width: 18px;
  height: 18px;
  flex: none;
  margin-top: 4px;
  accent-color: #08685b;
}
</style>
