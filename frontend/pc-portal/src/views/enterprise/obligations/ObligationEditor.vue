<template>
  <el-dialog v-model="visible" :title="item ? '调整履约计划' : '新增履约节点'" width="min(620px, 95vw)" top="5vh"
    :close-on-click-modal="false" :close-on-press-escape="!busy" :show-close="!busy" class="plan-editor">
    <div class="contract">
      <strong>{{ contract.title }}</strong>
      <small>#{{ contract.id }} · {{ contract.contractNo || '未编号' }} · {{ version }}</small>
    </div>
    <el-form label-position="top" :disabled="busy" @submit.prevent="save">
      <div class="pair primary">
        <el-form-item label="节点类型" required>
          <el-select v-model="form.category" aria-label="节点类型">
            <el-option v-for="(label, key) in types" :value="key" :label="label" :key="key" />
          </el-select>
        </el-form-item>
        <el-form-item label="事项名称" required>
          <el-input v-model="form.title" maxlength="160" placeholder="例如，首批设备到货验收" />
        </el-form-item>
      </div>
      <div class="pair">
        <el-form-item label="到期日" required>
          <el-date-picker v-model="form.dueDate" type="date" value-format="YYYY-MM-DD" placeholder="选择履约日期" />
        </el-form-item>
        <el-form-item label="提前提醒天数" required>
          <el-input-number v-model="form.remindDays" :min="0" :max="365" :precision="0" controls-position="right" />
        </el-form-item>
      </div>
      <div class="pair">
        <el-form-item label="跟进人">
          <el-input v-model="form.assignee" maxlength="64" placeholder="选填，仅作内部分工记录" />
        </el-form-item>
        <el-form-item v-if="financial" label="计划金额（人民币元）">
          <el-input v-model.trim="form.amount" inputmode="decimal" maxlength="17" placeholder="选填，最多两位小数" />
          <span v-if="badAmount" class="invalid" role="alert">请输入正数，整数最多 14 位，小数最多 2 位</span>
        </el-form-item>
      </div>
      <el-form-item v-if="contract.revision" label="签署条款摘录">
        <el-input v-model="form.clause" type="textarea" :rows="2" maxlength="500" show-word-limit placeholder="选填，粘贴一段在签署版本中只出现一次的原文" />
        <div class="source">
          <el-button type="primary" link :loading="reading" @click="toggleSource">{{ showing ? '收起原文' : '从签署版选取' }}</el-button>
          <span v-if="form.clause.trim() && source != null" :class="{ invalid: !match }">
            {{ match ? '已匹配唯一条款' : '摘录缺失或有多处匹配，请调整范围' }}
          </span>
        </div>
        <div v-if="showing" class="source-panel">
          <div class="source"><span>选中下方原文后点击摘录，或按 Ctrl / ⌘ + Enter。</span>
            <el-button ref="quoteButton" link type="primary" @mousedown.prevent @blur="clearQuote"
              @click="extract">摘录选中内容</el-button>
          </div>
          <div ref="body" role="region" aria-label="签署版原文" tabindex="0" class="content"
            @keydown.ctrl.enter.prevent="extract" @keydown.meta.enter.prevent="extract">{{ source }}</div>
        </div>
      </el-form-item>
      <el-form-item label="执行要求">
        <el-input v-model="form.description" type="textarea" :rows="2" maxlength="2000" show-word-limit placeholder="选填，例如交付标准、需核对的凭证" />
      </el-form-item>
    </el-form>
    <p class="fzt-sub">提醒显示在企业工作台和履约清单中。提前 0 天表示仅在到期当天及逾期后提示。</p>
    <el-alert v-if="conflict" title="计划已变化，当前输入已保留。请复制需要的内容，关闭后查看最新计划。" type="warning" :closable="false" />
    <template #footer>
      <el-button :disabled="busy" @click="visible = false">取消</el-button>
      <el-button type="primary" :loading="busy" :disabled="!ready" @click="save">保存节点</el-button>
    </template>
  </el-dialog>
</template>

<script setup>
import { computed, onBeforeUnmount, ref } from 'vue'
import { ElMessage } from 'element-plus'
import { contractApi, obligationApi } from '@/api'
import { locateQuote, quoteLines } from '@/utils/contracts'
import { useClauseSelection } from '@/utils/useClauseSelection'
import { isFinancial, types, validAmount } from '@/utils/obligations'

const emit = defineEmits(['saved', 'conflict'])
const visible = ref(false), busy = ref(false), conflict = ref(false), contract = ref({}), item = ref(null)
const form = ref({}), source = ref(null), body = ref(null), showing = ref(false), reading = ref(false)
const { quoteButton, selectedQuote, clearQuote } = useClauseSelection(body)
const version = computed(() => contract.value.revision ? '签署版 V' + contract.value.revision : '历史合同，无正文快照')
const financial = computed(() => isFinancial(form.value.category))
const badAmount = computed(() => financial.value && !!form.value.amount && !validAmount(form.value.amount))
const match = computed(() => locateQuote(source.value, form.value.clause))
const ready = computed(() => form.value.title?.trim() && form.value.dueDate && Number.isInteger(form.value.remindDays) &&
  !badAmount.value && !conflict.value && (!form.value.clause?.trim() || source.value == null || match.value))
let epoch = 0

function open(record, previous = null, quote = '') {
  epoch++
  contract.value = record
  item.value = previous
  source.value = null
  busy.value = conflict.value = showing.value = reading.value = false
  form.value = {
    title: previous?.title || '', category: previous?.category || 'RECEIVE',
    assignee: previous?.assignee || '', amount: previous?.amount || '', dueDate: previous?.dueDate || null,
    remindDays: previous?.remindDays ?? 7, clause: quoteLines(previous?.clause || quote), description: previous?.description || '',
  }
  visible.value = true
}

async function toggleSource() {
  if (reading.value) return
  if (source.value != null) { showing.value = !showing.value; return }
  const request = epoch
  reading.value = true
  try {
    const snapshot = await contractApi.version(contract.value.id, contract.value.revision)
    if (request === epoch) { source.value = snapshot.content; showing.value = true }
  } catch { /* A pasted quote can still be validated on save. */ }
  finally { if (request === epoch) reading.value = false }
}

function extract(event) {
  if (!showing.value || event?.repeat) return
  const text = selectedQuote(event)
  if (text == null) return ElMessage.warning('请在签署版原文中选择条款')
  if (!text || text.length > 500) return ElMessage.warning('请选择 1 至 500 个字符')
  form.value.clause = text
  if (match.value) showing.value = false
}

async function save() {
  if (!ready.value || busy.value) return
  const request = epoch
  const data = {
    ...form.value, title: form.value.title.trim(), amount: financial.value && form.value.amount ? form.value.amount : null,
    assignee: form.value.assignee.trim() || null, clause: form.value.clause.trim() || null, description: form.value.description.trim() || null,
  }
  busy.value = true
  try {
    if (item.value) await obligationApi.edit(item.value, data)
    else await obligationApi.create(contract.value, data)
    if (request !== epoch) return
    visible.value = false
    ElMessage.success('履约节点已保存')
    emit('saved', !item.value)
  } catch (e) {
    if (request === epoch && [404, 409].includes(e.response?.status)) {
      conflict.value = true
      emit('conflict')
    }
  } finally { if (request === epoch) busy.value = false }
}
onBeforeUnmount(() => { epoch++ })
defineExpose({ open })
</script>

<style scoped>
.contract { display: grid; gap: 3px; background: #f1f7f5; color: var(--deep); border-radius: 8px; padding: 10px 14px; margin-bottom: 14px; overflow-wrap: anywhere; }
.contract small { color: var(--muted); font-size: 13px; }
.pair { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0 14px; }
.primary { grid-template-columns: 140px minmax(0, 1fr); }
.el-form-item { margin-bottom: 13px; }
.el-form-item :deep(.el-form-item__label) { margin: 0 0 5px; font-weight: 500; }
.pair :deep(.el-date-editor), .el-input-number { width: 100%; min-width: 0; }
.source { display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 6px; width: 100%; font-size: 12px; color: var(--green); }
.source-panel { width: 100%; min-width: 0; }
.content { padding: 10px; background: var(--paper); white-space: pre-wrap; line-height: 1.7; max-height: 155px; overflow: auto; overflow-wrap: anywhere; user-select: text; }
.invalid { font-size: 12px; color: #b42318; line-height: 1.5; }
.el-alert { margin-top: 12px; }
@media (max-width: 540px) { .pair { grid-template-columns: minmax(0, 1fr); } }
</style>
