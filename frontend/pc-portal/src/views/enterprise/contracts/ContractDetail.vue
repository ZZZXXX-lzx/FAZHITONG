<template>
  <div class="detail">
    <router-link v-if="route.query.from === 'obligations'" class="return" :to="returnToBoard(route.query)">‹ 合同履约清单</router-link>
    <router-link v-else-if="route.query.from === 'agenda'" class="return" :to="backToAgenda(route.query)">‹ 我的日程</router-link>
    <router-link v-else class="return" :to="{ path: '/enterprise/contracts', query: route.query }">‹ 合同管理</router-link>
    <el-skeleton v-if="loading" :rows="9" animated />
    <div v-else-if="!contract" class="fzt-panel">暂时无法打开合同 <el-button link type="primary" @click="load">重新加载</el-button></div>
    <template v-else>
      <div class="fzt-heading">
        <div>
          <h1>{{ contract.title }}</h1>
          <p>{{ contract.contractNo || '未编号' }} · {{ contract.revision ? '最新版本 V' + contract.revision : '暂无版本' }}</p>
        </div>
        <div class="fzt-actions">
          <router-link v-if="contract.revision" :to="{path:'/studio',query:{tab:'contract',contract:contract.id}}">合同审阅与条款检查</router-link>
          <el-tag :type="statusColor[contract.status]" size="large">{{ statuses[contract.status] }}</el-tag>
          <el-button @click="$router.push({ name: 'Agenda', query: { contractId: String(contract.id) } })">合同日程</el-button>
          <template v-if="isCurrent && !reading && !readFailed">
            <el-button v-if="contract.status === 'DRAFT'" type="primary" :icon="EditPen" @click="edit">{{ revision ? '修订正文' : '录入正文' }}</el-button>
            <el-button v-for="action in available" :key="action" :type="actions[action].type" :disabled="busy || (action === 'SUBMIT' && !revision)"
              @click="transition(action)">{{ actions[action].label }}</el-button>
          </template>
          <el-button v-else-if="!isCurrent" @click="select(contract.revision)">返回最新版本</el-button>
        </div>
      </div>

      <section class="metadata fzt-panel">
        <div v-for="[label, value] in metadata" :key="label"><small>{{ label }}</small>{{ value || '—' }}</div>
      </section>
      <ObligationBoard v-if="signed" ref="plans" :key="user.token + ':' + contract.id"
        :contract="contract" @locate="locatePlan" />
      <div class="columns">
        <section class="fzt-panel document">
          <div class="fzt-heading">
            <h2>合同正文</h2>
            <div v-if="history.length" class="fzt-actions">
              <el-select class="versions" aria-label="阅读版本" :model-value="revision" @change="select">
                <el-option v-for="item in history" :key="item.revision" :label="'V' + item.revision + (item.revision === contract.revision ? ' · 最新' : '')" :value="item.revision" />
              </el-select>
              <el-select v-if="prior.length" class="compare" aria-label="对比版本" v-model="compareTo" clearable placeholder="对比旧版" @change="compare">
                <el-option v-for="item in prior" :key="item.revision" :label="'与 V' + item.revision + ' 对比'" :value="item.revision" />
              </el-select>
            </div>
          </div>
          <el-skeleton v-if="reading" :rows="6" animated />
          <div v-else-if="readFailed">版本加载失败 <el-button link type="primary" @click="select(revision)">重试</el-button></div>
          <el-empty v-else-if="!snapshot" description="尚未保存正文">
            <el-button v-if="contract.status === 'DRAFT'" type="primary" plain @click="edit">创建首个版本</el-button>
          </el-empty>
          <template v-else>
            <p class="fzt-sub note">V{{ revision }} · {{ snapshot.changeNote }} · {{ dateTime(snapshot.createTime) }}</p>
            <div v-if="diff" class="legend">
              V{{ compareTo }} → V{{ revision }}
              <del>删除</del><ins>新增</ins>
              <span v-if="diff.mode !== 'char'">差异较大，按{{ diff.mode === 'line' ? '行' : '全文' }}对比</span>
              <el-button link type="primary" @click="closeComparison">结束对比</el-button>
            </div>
            <div v-else-if="located" class="legend">已定位到选中条款 <el-button link type="primary" @click="located = null">清除高亮</el-button></div>
            <div v-if="signed && isCurrent && !diff" class="quote-action fzt-actions">
              <span class="fzt-sub">选中原文后点击摘录，或按 Ctrl / ⌘ + Enter。</span>
              <el-button ref="quoteButton" type="primary" link @mousedown.prevent @blur="clearQuote"
                @click="extractPlan">摘录新建节点</el-button>
            </div>
            <div ref="body" v-loading="comparing" class="text" role="region" aria-label="版本正文" tabindex="0"
              @keydown.ctrl.enter.prevent="extractPlan" @keydown.meta.enter.prevent="extractPlan">
              <template v-if="diff"><template v-for="(part, i) in diff.parts" :key="i"><ins v-if="part.added">{{ part.value }}</ins><del v-else-if="part.removed">{{ part.value }}</del><span v-else>{{ part.value }}</span></template></template>
              <template v-else-if="located">{{ located.before }}<mark ref="highlight">{{ located.quote }}</mark>{{ located.after }}</template>
              <template v-else>{{ snapshot.content }}</template>
            </div>
          </template>

          <details v-if="history.length">
            <summary>版本历史（{{ history.length }}）</summary>
            <button v-for="item in history" :key="item.revision" class="version" :aria-pressed="item.revision === revision" @click="select(item.revision)">
              <strong>V{{ item.revision }}</strong><span>{{ item.changeNote }}</span><small>{{ dateTime(item.createTime) }}</small>
            </button>
          </details>
        </section>

        <aside class="fzt-panel">
          <div class="fzt-heading"><h2>审查结果</h2><span v-if="revision" class="fzt-sub">V{{ revision }}</span></div>
          <div v-if="snapshot" class="review-actions">
            <el-select v-model="dimension" aria-label="审查维度" :disabled="reviewing">
              <el-option v-for="(name, key) in dimensions" :label="name" :value="key" :key="key" />
            </el-select>
            <el-button type="primary" :loading="reviewing" @click="review">{{ result ? '重新审查' : '开始审查' }}</el-button>
          </div>
          <el-skeleton v-if="reading || reviewing" animated :rows="5" />
          <ReviewResult v-else-if="result" :result="result" :text="snapshot?.content" @locate="locate" />
          <p v-else-if="reviewFailed" class="fzt-sub">未能读取审查记录 <el-button link type="primary" @click="select(revision)">重试</el-button></p>
          <p v-else class="fzt-sub">{{ snapshot ? '此版本尚未审查。审查将使用此版本的完整正文，请先确认可供处理。' : '请先选择已保存的正文版本。' }}</p>
        </aside>
      </div>
    </template>

    <el-dialog v-model="editing" width="810px" :title="baseRevision ? '基于 V' + baseRevision + ' 修订正文' : '录入合同正文'"
      top="6vh" :close-on-click-modal="false" :before-close="cancelEdit">
      <el-form label-position="top">
        <el-form-item label="合同正文"><el-input type="textarea" v-model="draft" :rows="15" maxlength="50000" show-word-limit /></el-form-item>
        <el-form-item label="修改说明"><el-input v-model.trim="note" placeholder="例如，补充交付时间和验收标准" maxlength="256" /></el-form-item>
      </el-form>
      <el-alert v-if="conflict" title="合同已变化。当前草稿仍在此处，请先复制保留，再刷新合同并重新合并。" type="warning" :closable="false" />
      <template #footer>
        <el-button @click="cancelEdit()">取消</el-button>
        <el-button v-if="conflict" @click="copyDraft">复制草稿</el-button>
        <el-button v-if="conflict" type="primary" @click="refreshAfterConflict">刷新合同</el-button>
        <el-button v-else type="primary" :disabled="!draft.trim() || draft === snapshot?.content" :loading="saving" @click="save">
          保存为 V{{ baseRevision + 1 }}
        </el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
import { computed, nextTick, ref, watch, onUnmounted } from 'vue'
import { backToAgenda } from '@/utils/agenda'
import { useRoute, onBeforeRouteLeave, onBeforeRouteUpdate } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import { EditPen } from '@element-plus/icons-vue'
import { contractApi } from '@/api'
import { compareText, dateTime, dimensions, locateQuote, statuses, statusColor } from '@/utils/contracts'
import { useClauseSelection } from '@/utils/useClauseSelection'
import ReviewResult from './ReviewResult.vue'
import ObligationBoard from '../obligations/ObligationBoard.vue'
import { returnToBoard } from '@/utils/obligations'
import { useUserStore } from '@/store/user'

const route = useRoute()
const user = useUserStore()
const plans = ref(null), body = ref(null)
const { quoteButton, selectedQuote, clearQuote } = useClauseSelection(body)
const signed = computed(() => ['SIGNED', 'ARCHIVED'].includes(contract.value?.status))
const id = computed(() => route.params.id)
const contract = ref(null)
const history = ref([])
const snapshot = ref(null)
const loading = ref(true)
const revision = ref(0)
const reading = ref(false)
const readFailed = ref(false)
const compareTo = ref(null)
const comparing = ref(false)
const diff = ref(null)
const result = ref(null)
const reviewing = ref(false)
const reviewFailed = ref(false)
const dimension = ref('GENERAL')
const located = ref(null)
const highlight = ref(null)
const editing = ref(false)
const saving = ref(false)
const busy = ref(false)
const conflict = ref(false)
const draft = ref('')
const note = ref('')
const baseRevision = ref(0)
let loadId = 0
let selection = 0
let comparison = 0

const actions = {
  SUBMIT: { label: '提交待签', message: '提交后正文将锁定，退回草稿后才可修订。' },
  RETURN: { label: '退回草稿', message: '退回后可继续修订正文。' },
  SIGN: { label: '登记签署', type: 'primary' },
  ARCHIVE: { label: '归档', message: '归档后无法再变更合同状态。', type: 'primary' },
  VOID: { label: '作废', message: '作废后无法恢复，已保存的版本和审查记录将保留。', type: 'danger' },
}
const available = computed(() => ({
  DRAFT: ['SUBMIT', 'VOID'], PENDING_SIGN: ['SIGN', 'RETURN', 'VOID'], SIGNED: ['ARCHIVE'],
})[contract.value?.status] || [])
const isCurrent = computed(() => revision.value === contract.value?.revision)
const prior = computed(() => history.value.filter(item => item.revision < revision.value))
const metadata = computed(() => {
  const c = contract.value
  const fields = [['甲方', c.partyA], ['乙方', c.partyB], ['合同金额', c.amount], ['签署日期', c.signDate], ['到期日期', c.expireDate]]
  if (c.signerName) fields.push(['线下签署人', c.signerName], ['登记时间', dateTime(c.signTime)])
  if (c.archiveTime) fields.push(['归档时间', dateTime(c.archiveTime)])
  return fields
})

async function load() {
  const request = ++loadId
  ++selection
  closeComparison()
  contract.value = null
  loading.value = true
  try {
    const [record, versions] = await Promise.all([contractApi.get(id.value), contractApi.history(id.value)])
    if (request !== loadId) return
    contract.value = record
    history.value = versions
    await select(record.revision)
  } catch { /* The page offers a retry. */ }
  finally { if (request === loadId) loading.value = false }
}

async function select(version) {
  const request = ++selection
  revision.value = version
  snapshot.value = result.value = located.value = null
  reviewing.value = reading.value = readFailed.value = reviewFailed.value = false
  closeComparison()
  if (!version) return
  reading.value = true
  const [body, report] = await Promise.allSettled([
    contractApi.version(id.value, version), contractApi.latestReview(id.value, version),
  ])
  if (request !== selection) return
  reading.value = false
  if (body.status !== 'fulfilled') { readFailed.value = true; return }
  snapshot.value = body.value
  reviewFailed.value = report.status === 'rejected'
  result.value = report.value || null
  dimension.value = result.value?.dimension || 'GENERAL'
}

function closeComparison() {
  ++comparison
  compareTo.value = diff.value = null
  comparing.value = false
}

async function compare(target) {
  if (!target) return closeComparison()
  const request = ++comparison
  located.value = diff.value = null
  comparing.value = true
  try {
    const prior = await contractApi.version(id.value, target)
    if (request === comparison && snapshot.value) diff.value = compareText(prior.content, snapshot.value.content)
  } catch {
    if (request === comparison) closeComparison()
  } finally { if (request === comparison) comparing.value = false }
}

async function locate(quote) {
  closeComparison()
  located.value = locateQuote(snapshot.value.content, quote)
  await nextTick()
  highlight.value?.scrollIntoView({ block: 'center' })
}

async function locatePlan(item) {
  if (item.contractId !== contract.value?.id || !item.clause) return
  const request = loadId
  if (item.contractRevision !== revision.value || !snapshot.value) await select(item.contractRevision)
  if (request !== loadId || revision.value !== item.contractRevision || !snapshot.value) return
  if (!locateQuote(snapshot.value.content, item.clause)) return ElMessage.warning('原文未能唯一定位，请核对签署版本')
  await locate(item.clause)
}

function extractPlan(event) {
  if (!signed.value || !isCurrent.value || diff.value || !snapshot.value || event?.repeat) return
  const quote = selectedQuote(event)
  if (quote == null) return ElMessage.warning('请先在签署版正文中选中需要跟进的条款')
  if (!quote || quote.length > 500) return ElMessage.warning('请选择 1 至 500 个字符')
  if (!locateQuote(snapshot.value.content, quote)) return ElMessage.warning('摘录无法唯一定位，请调整选择范围')
  plans.value?.add(quote)
}

async function review() {
  if (reviewing.value || !snapshot.value) return
  const request = selection
  reviewing.value = true
  try {
    const report = await contractApi.reviewVersion(id.value, revision.value, dimension.value)
    if (request === selection) {
      result.value = report
      located.value = null
      reviewFailed.value = false
    }
  } catch { /* Keep any previous result and allow retry. */ }
  finally { if (request === selection) reviewing.value = false }
}

function edit() {
  baseRevision.value = revision.value
  draft.value = snapshot.value?.content || ''
  note.value = ''
  conflict.value = false
  editing.value = true
}

async function save() {
  if (saving.value || !draft.value.trim()) return
  const request = loadId
  saving.value = true
  try {
    await contractApi.revise(id.value, { baseRevision: baseRevision.value, content: draft.value, changeNote: note.value })
    if (request !== loadId) return
    editing.value = false
    ElMessage.success('新版本已保存')
    await load()
  } catch (error) {
    conflict.value = error.response?.status === 409
  } finally { saving.value = false }
}

async function copyDraft() {
  try {
    await navigator.clipboard.writeText(draft.value)
    ElMessage.success('草稿已复制')
  } catch { ElMessage.warning('请手动选中并复制正文') }
}

function dirty() {
  return editing.value && (draft.value !== (snapshot.value?.content || '') || !!note.value)
}
async function canLeave() {
  if (!dirty()) return true
  if (saving.value) return false
  try {
    await ElMessageBox.confirm('离开将丢弃本次未保存的修改。', '放弃修改？', { type: 'warning', confirmButtonText: '放弃修改', cancelButtonText: '继续编辑' })
    return true
  } catch { return false }
}
async function cancelEdit(done) {
  if (!await canLeave()) return
  editing.value = false
  done?.()
}
async function refreshAfterConflict() {
  if (!await canLeave()) return
  editing.value = false
  await load()
}

async function transition(action) {
  if (busy.value || !isCurrent.value) return
  const record = contract.value
  const request = loadId
  busy.value = true
  try {
    let signer
    if (action === 'SIGN') {
      const answer = await ElMessageBox.prompt('请确认双方已在线下签署此版本，填写实际签署人。此操作只登记签署信息，不生成电子签章。', '登记线下签署', {
        inputPlaceholder: '实际签署人', inputValidator: input => !!input?.trim() && input.length <= 64 || '请输入 1 至 64 个字符',
        confirmButtonText: '确认登记', cancelButtonText: '取消',
      })
      signer = answer.value.trim()
    } else {
      await ElMessageBox.confirm(actions[action].message, actions[action].label + '？', {
        type: 'warning', confirmButtonText: actions[action].label, cancelButtonText: '取消',
      })
    }
    if (request !== loadId) return
    const next = await contractApi.transition(record.id, record.revision, action, signer)
    if (request === loadId) contract.value = next
  } catch (error) {
    if (request === loadId && error.response?.status === 409) await load()
  } finally { busy.value = false }
}

function unload(event) {
  if (dirty()) { event.preventDefault(); event.returnValue = true }
}
watch([id, () => user.token], ([, token], previous) => {
  if (previous && token !== previous[1]) {
    editing.value = conflict.value = saving.value = busy.value = false
    draft.value = note.value = ''
    snapshot.value = result.value = contract.value = null
    history.value = []
  }
  if (token) load()
  else { ++loadId; ++selection; ++comparison }
}, { immediate: true })
onBeforeRouteLeave(canLeave)
onBeforeRouteUpdate(canLeave)
window.addEventListener('beforeunload', unload)
onUnmounted(() => {
  ++loadId
  ++selection
  ++comparison
  window.removeEventListener('beforeunload', unload)
})
</script>

<style scoped>
.quote-action { justify-content: space-between; margin: 10px 0; }
.detail { width: min(1200px, calc(100% - 48px)); margin: 24px auto 48px; overflow-wrap: anywhere; }
.return { font-size: 14px; display: inline-block; margin-bottom: 12px; }
.metadata { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 16px; font-size: 14px; padding-block: 18px; }
.metadata small { display: block; color: var(--muted); margin-bottom: 5px; font-size: 13px; }
.columns { display: grid; grid-template-columns: minmax(0, 1.9fr) minmax(335px, 1fr); gap: 20px; margin-top: 20px; align-items: start; }
h2 { font-size: 18px; }
.versions { width: 116px; }
.compare { width: 142px; }
.note { margin-bottom: 16px; }
.text { white-space: pre-wrap; overflow: auto; max-height: 67vh; min-height: 320px; padding: 28px; background: #fafbf9; border: 1px solid #e5ece8; border-radius: 8px; font: 17px/2 var(--serif); }
mark { background: #ffdfa1; color: #503615; padding-block: 2px; }
.legend { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; font-size: 13px; margin-bottom: 15px; }
.legend del, .legend ins { padding: 2px 6px; border-radius: 4px; }
del { background: #fce1df; color: #982920; }
ins { background: #ccefe0; color: #085544; }
details { border-top: 1px solid var(--line); margin-top: 24px; padding-top: 18px; }
summary { font-weight: 600; cursor: pointer; }
.version { display: grid; grid-template-columns: 40px 1fr auto; gap: 10px; color: var(--ink); padding: 12px; border: 0; border-radius: 6px; text-align: left; width: 100%; margin-top: 8px; background: none; font-size: 14px; }
.version[aria-pressed=true], .version:hover { background: var(--el-color-primary-light-9); }
.version small { color: var(--muted); }
.review-actions { display: flex; align-items: center; gap: 12px; margin-bottom: 18px; }
@media(max-width: 860px) {
  .columns { grid-template-columns: 1fr; gap: 14px; margin-top: 14px; }
  .metadata { grid-template-columns: repeat(3, 1fr); }
  .detail { width: calc(100% - 28px); margin-top: 14px; }
  .text { font-size: 16px; min-height: 180px; max-height: 50vh; padding: 16px; }
}
@media(max-width: 540px) {
  .metadata { grid-template-columns: repeat(2, 1fr); }
  .version { grid-template-columns: 34px 1fr; }
  .version small { grid-column: 2; }
}
</style>
