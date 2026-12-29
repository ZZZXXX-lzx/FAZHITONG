<template>
  <section ref="panel" class="reviews" aria-label="待复核原文" :aria-busy="loading">
    <h4>待复核原文</h4>
    <p>
      点标题查看官方原文。法规可按版本单独复查，核对目录、文件和条号后才会入库。暂时无法确认的原文会保留在这里。
      <span v-if="!online" class="offline">更新进程暂未连接。复查请求会保存，恢复后分批处理。</span>
    </p>
    <form @submit.prevent="search">
      <label
        >资料来源
        <select v-model="feed" @change="search">
          <option value="">全部来源</option>
          <option v-for="key in sources" :key="key" :value="key">
            {{ names[key] || key }}（{{ result?.counts[key] || 0 }}）
          </option>
        </select>
      </label>
      <label
        >复核原因
        <select v-model="reason" @change="search">
          <option value="">全部原因</option>
          <option v-for="key in causes" :key="key" :value="key">
            {{ explain(key)[0] }}（{{ result?.reasonCounts?.[key] || 0 }}）
          </option>
        </select>
      </label>
      <label class="keyword"
        >原文标题
        <input v-model="input" type="search" maxlength="128" placeholder="按标题关键词查找" />
      </label>
      <div class="actions">
        <label class="queued"
          ><input v-model="queuedOnly" type="checkbox" @change="search" />仅看排队中</label
        >
        <el-button native-type="submit" type="primary" :loading="loading">查找原文</el-button>
        <el-button @click="reset">重置筛选</el-button>
      </div>
    </form>
    <p v-if="notice" role="status" class="notice">{{ notice }}</p>
    <div v-if="failed" role="alert">
      待复核列表暂时无法读取。 <el-button link type="primary" @click="load(lastPage)">重试</el-button>
    </div>
    <p v-else-if="loading" role="status">正在读取待复核原文…</p>
    <template v-else-if="result">
      <div class="meta">
        <b role="status">匹配 {{ result.total }} 项</b>
        <span v-if="result.total">第 {{ result.page }} / {{ result.pages }} 页</span>
        <el-button link type="primary" :loading="exporting" :disabled="!result.total || exporting || input.trim() !== keyword" @click="downloadCsv">导出 CSV</el-button>
        <el-button link type="primary" @click="load(result.page)">刷新复核列表</el-button>
      </div>
      <p v-if="input.trim() !== keyword" role="status">标题已修改，点击“查找原文”或按回车更新结果后即可导出。</p>
      <p v-if="!result.total">没有符合条件的记录。可重置筛选后重新查找。</p>
      <ol v-else :start="(result.page - 1) * result.size + 1">
        <li v-for="row in result.items" :key="row.sourceUrl">
          <a v-if="official(row.sourceUrl)" :href="row.sourceUrl" target="_blank" rel="noopener noreferrer"
            >{{ row.title }} ↗</a
          >
          <span v-else>{{ row.title }}（无可用官方链接）</span>
          <small>{{ names[row.feed] || row.feed }} · 最近检查 {{ row.checkedAt }}</small>
          <div class="reason">
            <b>{{ explain(row.reason)[0] }}</b>
            <span>{{ explain(row.reason)[1] }}</span>
            <span v-if="row.requestedAt" class="waiting">排队中 · {{ stamp(row.requestedAt) }} 提交</span>
            <el-button
              v-else-if="canCheck(row)"
              size="small"
              type="primary"
              plain
              :loading="sending === row.sourceUrl"
              :disabled="!!sending"
              @click="recheck(row)"
              >复查此版本</el-button
            >
          </div>
          <small v-if="retry === row.sourceUrl" role="alert"
            >暂未确认排队结果，请刷新列表或重新提交。重复请求会合并。</small
          >
        </li>
      </ol>
      <div v-if="result.pages > 1" class="pager">
        <el-pagination
          small
          :pager-count="5"
          layout="prev, pager, next"
          :page-size="result.size"
          :current-page="result.page"
          :total="result.total"
          @current-change="go"
        />
      </div>
    </template>
  </section>
</template>

<script setup>
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { libraryApi } from '@/api'

const props = defineProps({ names: Object, version: String, online: Boolean })
const reasons = {
  DOC: ['旧版 Word', '文档结构复杂，需人工核对正文范围。'],
  PDF: ['PDF 文件', '请核对官方 PDF 的文字或扫描页。'],
  RTF: ['RTF 文件', '需人工核对富文本排版和条号。'],
  MISSING: ['缺少原件', '来源未提供可核实的文字版本。'],
  METADATA: ['版本信息异常', '请核对版本、公布日期、效力和发布机关。'],
  TITLE: ['标题待核', '文件标题未匹配或正文存在乱码。'],
  ARTICLES: ['条号或正文异常', '请核对缺号、重号、分条或正文缺失。'],
  CATALOG: ['目录待核', '未在同一公布日的目录中唯一匹配该版本。'],
  CASE_SPLIT: ['案例拆分待核', '需人工确认每个案例的标题和正文边界。'],
  REDIRECT: ['链接跳转', '访问原文时返回了来源网站首页。'],
  PAGE: ['格式待核', '网页或文件结构无法可靠识别。'],
  EXCLUDED: ['排除清单', '此编号按既有排除清单保留复核，不加入公开索引。'],
  UNKNOWN: ['待分类', '此前未记录具体原因，请查看官方原文。'],
}
const explain = (key) => (Object.hasOwn(reasons, key) ? reasons[key] : reasons.UNKNOWN)
const reason = ref(''),
  queuedOnly = ref(false)
const sending = ref(''),
  retry = ref(''),
  notice = ref(''),
  exporting = ref(false)
function csvCell(value) {
  const text = String(value ?? '').replace(/[\r\n]+/g, ' ')
  // Keep spreadsheet applications from treating a public title as a formula.
  const safe = /^[\s\u200B]*[=+\-@＝＋－＠]/u.test(text) || text.startsWith('\t') ? "'" + text : text
  return '"' + safe.replace(/"/g, '""') + '"'
}
async function downloadCsv() {
  if (exporting.value || !result.value?.total || input.value.trim() !== keyword.value) return
  const id = sequence
  notice.value = ''
  exporting.value = true
  try {
    const data = await libraryApi.exportReviews({
      feed: feed.value,
      keyword: keyword.value,
      reason: reason.value,
      queuedOnly: queuedOnly.value,
      page: 1,
    })
    if (id !== sequence || input.value.trim() !== keyword.value) return
    if (!Array.isArray(data.items)) throw new Error('导出数据不完整')
    if (!data.items.length) {
      notice.value = '清单已更新，没有可导出的匹配项。请刷新复核列表。'
      return
    }
    const header = ['来源', '原文标题', '复核原因', '原因说明', '官方链接', '排队时间（北京时间）', '最近检查时间']
    const lines = [header.map(csvCell).join(',')]
    for (const row of data.items) {
      const [label, desc] = explain(row.reason)
      lines.push([
        props.names?.[row.feed] || row.feed,
        row.title,
        label,
        desc,
        official(row.sourceUrl) ? row.sourceUrl : '',
        row.requestedAt ? stamp(row.requestedAt) : '',
        row.checkedAt || '',
      ].map(csvCell).join(','))
    }
    const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = '待复核原文清单.csv'
    document.body.append(link)
    link.click()
    link.remove()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
    notice.value = data.truncated
      ? `已导出前 ${data.items.length} 项（共 ${data.total} 项，请缩小筛选范围后导出其余项）。`
      : `已导出 ${data.items.length} 项待复核原文。`
  } catch {
    if (id === sequence) notice.value = '导出失败，请稍后重试。'
  } finally {
    exporting.value = false
  }
}
const causes = computed(() => [
  ...new Set([...Object.keys(result.value?.reasonCounts || {}), reason.value].filter(Boolean)),
])
function canCheck(row) {
  return (
    ['local', 'national'].includes(row.feed) &&
    /^https:\/\/flk\.npc\.gov\.cn\/detail\?id=[0-9a-f]{32}$/.test(row.sourceUrl)
  )
}
function stamp(utc) {
  const t = Date.parse(utc)
  return Number.isFinite(t) ? new Date(t + 8 * 3600000).toISOString().slice(0, 16).replace('T', ' ') : '已'
}
async function recheck(row) {
  if (sending.value || !canCheck(row) || row.requestedAt) return
  sending.value = row.sourceUrl
  retry.value = notice.value = ''
  try {
    const data = await libraryApi.recheck(row.sourceUrl)
    const current = result.value?.items.find((it) => it.sourceUrl === row.sourceUrl)
    if (current) current.requestedAt = data.requestedAt
    notice.value = data.queued ? '已加入复查队列。结果将随更新进度刷新。' : '这份原文已在排队，无需重复提交。'
    if (loading.value) await load(lastPage.value)
  } catch {
    retry.value = row.sourceUrl
    await load(lastPage.value)
    const current = result.value?.items.find((it) => it.sourceUrl === row.sourceUrl)
    if (current?.requestedAt) retry.value = ''
    if (!current && !failed.value) notice.value = '复核清单已更新，请核对该原文的最新状态。'
  } finally {
    sending.value = ''
  }
}
const panel = ref()
const feed = ref(''),
  input = ref(''),
  keyword = ref('')
const result = ref(null),
  loading = ref(false),
  failed = ref(false),
  lastPage = ref(1)
const sources = computed(() => [
  ...new Set([...Object.keys(props.names), ...Object.keys(result.value?.counts || {})]),
])
const hosts = new Set([
  'www.court.gov.cn',
  'www.spp.gov.cn',
  'flk.npc.gov.cn',
  'www.cac.gov.cn',
  'treaty.mfa.gov.cn',
  'www.jsfy.gov.cn',
  'ipc.court.gov.cn',
])
function official(url) {
  try {
    const u = new URL(url)
    return u.protocol === 'https:' && !u.username && !u.password && !u.port && hosts.has(u.hostname)
  } catch {
    return false
  }
}
let sequence = 0
async function load(page) {
  const id = ++sequence
  lastPage.value = page
  loading.value = true
  failed.value = false
  try {
    const data = await libraryApi.reviews({
      feed: feed.value,
      keyword: keyword.value,
      reason: reason.value,
      queuedOnly: queuedOnly.value,
      page,
    })
    if (id === sequence) {
      result.value = data
      notice.value = ''
      if (data.items.some((item) => item.sourceUrl === retry.value && item.requestedAt)) retry.value = ''
    }
  } catch {
    if (id === sequence) failed.value = true
  } finally {
    if (id === sequence) loading.value = false
  }
}
function search() {
  notice.value = retry.value = ''
  keyword.value = input.value.trim()
  load(1)
}
function reset() {
  input.value = feed.value = reason.value = ''
  queuedOnly.value = false
  search()
}
function go(page) {
  if (page === result.value.page) return
  load(page)
  panel.value?.scrollIntoView({ block: 'start' })
}
watch(
  () => props.version,
  () => load(loading.value ? lastPage.value : result.value?.page || 1),
  { immediate: true },
)
onBeforeUnmount(() => {
  sequence++
})
</script>

<style scoped>
.reviews {
  margin-top: 14px;
  padding: 16px;
  background: white;
  border-radius: 8px;
  border: 1px solid #d5e8e5;
  font-size: 14px;
  scroll-margin-top: 88px;
  container-type: inline-size;
}
h4 {
  margin: 0;
  font-size: 16px;
}
p,
small {
  color: #526b65;
  line-height: 1.6;
  font-size: 13px;
}
.meta,
.actions {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}
form {
  display: grid;
  grid-template-columns: minmax(0, 1.18fr) minmax(0, 0.95fr) minmax(0, 1fr) auto;
  gap: 10px;
  align-items: flex-end;
  margin: 12px 0;
}
form .el-button {
  margin: 0;
}
label {
  min-width: 0;
  display: grid;
  gap: 5px;
  max-width: 100%;
}
select,
input {
  min-width: 0;
  height: 32px;
  max-width: 100%;
  border: 1px solid #b6cfc9;
  border-radius: 5px;
  background: white;
  color: #264d46;
  padding: 4px 8px;
  font: inherit;
}
.queued {
  display: flex;
  align-items: center;
  cursor: pointer;
}
.queued input {
  accent-color: #076455;
  margin: 0;
}
.offline {
  color: #895401;
  display: block;
}
.notice,
.waiting {
  color: #076455;
  font-weight: 600;
}
.reason {
  margin-top: 5px;
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px 10px;
  color: #445f58;
  font-size: 13px;
}
.reason b {
  color: #805009;
  background: #fff3da;
  padding: 1px 7px;
  border-radius: 4px;
  font-weight: 500;
}
.reason .el-button,
.waiting {
  margin-left: auto;
}
@media (max-width: 600px) {
  .reviews {
    padding: 10px;
  }
  .reason .el-button,
  .waiting {
    margin-left: 0;
  }
  .reason span {
    flex-basis: 100%;
  }
}
@container (max-width: 865px) {
  form {
    grid-template-columns: minmax(0, 1.12fr) minmax(0, 0.9fr) minmax(0, 1fr);
  }
  .actions {
    grid-column: 1/-1;
  }
}
@container (max-width: 600px) {
  form {
    grid-template-columns: minmax(0, 1fr);
  }
  .actions {
    gap: 8px;
  }
}
[role='alert'] {
  color: #96380a;
}

ol {
  margin: 8px 0;
  padding-left: 34px;
  line-height: 1.6;
}
li {
  padding: 8px 0;
  border-top: 1px solid #e1ebe6;
  overflow-wrap: anywhere;
}
a {
  color: #076455;
  text-underline-offset: 3px;
}
small {
  display: block;
}
.pager {
  display: flex;
  justify-content: center;
  overflow-x: auto;
}
</style>
