<template>
  <section class="library-updates" aria-label="法规与案例自动更新">
    <div class="sync-head">
      <div>
        <h3>法规与案例自动更新</h3>
        <p v-if="failure">更新状态读取失败，现有资料仍可使用。</p>
        <p v-else-if="!info">正在读取更新状态…</p>
        <p v-else-if="!info.online">更新进程暂未连接，现有资料仍可使用。</p>
        <p v-else>
          每 {{ info.intervalHours }} 小时检查一次 · {{ info.feeds.length }} 个来源
          <span v-if="busy"> · 正在检查</span>
          <span v-if="delayed" class="delayed"> · {{ delayed }} 个来源待重试</span>
          <span v-if="info.reviewTotal"> · {{ info.reviewTotal }} 项待复核</span>
        </p>
      </div>
      <div class="buttons">
        <el-button :loading="checking" @click="inspect">资料质检</el-button>
        <el-button v-if="failure || !info?.online" @click="refresh()">刷新状态</el-button>
        <el-button v-else @click="expanded = !expanded" :aria-expanded="expanded">{{ expanded ? '收起明细' : '更新明细' }}</el-button>
        <el-button type="primary" plain :loading="sending || busy" :disabled="!info?.online || failure" @click="refresh(true)">立即检查更新</el-button>
      </div>
    </div>
    <section v-if="report" class="quality" aria-label="资料质检报告">
      <div class="sync-head">
        <strong>资料质检 · {{ checkedAt }}</strong>
        <el-button link @click="report=null">收起报告</el-button>
      </div>
      <div class="metrics">
        <div v-for="(name,key) in metrics" :key="key">
          <span>{{name}}</span><b>{{Number(report.counts[key]).toLocaleString('zh-CN')}}</b>
        </div>
      </div>
      <p v-if="!report.issues.length">本次未发现缺失来源或正文、孤立条文、版本内条号重复或在架案例正文完全重复。</p>
      <div v-else class="table-wrap">
        <table>
          <thead><tr><th>需核对的项目</th><th>数量</th><th>库内 ID 示例（最多 10 个）</th></tr></thead>
          <tbody><tr v-for="x in report.issues" :key="x.reason">
            <th>{{x.reason}}</th><td>{{x.total}}</td><td>{{x.examples}}</td>
          </tr></tbody>
        </table>
      </div>
      <p>重复项按组统计，展示每组最小 ID。质检只读，不自动删除或改写资料。原文索引和待复核项不计作新增案例。数据更新后请重新质检。</p>
    </section>
    <template v-if="expanded && info">
      <div class="table-wrap">
        <table>
          <thead><tr><th>官方来源</th><th>状态</th><th>上次成功检查</th><th>下次检查</th><th>下轮续查</th><th>新增 / 条文</th><th>本轮说明</th></tr></thead>
          <tbody>
            <tr v-for="row in sortedFeeds" :key="row.feed">
              <th>{{ names[row.feed] }}</th>
              <td :class="{ delayed: isDelayed(row) }">{{ labels[row.state] || '等待检查' }}</td>
              <td>{{ stamp(row.lastSuccess) }}</td>
              <td>{{ ['running','queued'].includes(row.state) ? '本轮结束后' : stamp(row.nextCheck) }}</td>
              <td>{{ row.resumePage > 1 ? '第 ' + row.resumePage + ' 页' : '首页' }}</td>
              <td v-if="['jiangsu','ipc'].includes(row.feed)">{{ row.added }} 条索引</td>
              <td v-else>{{ row.added }} / {{ row.articles }}</td>
              <td>{{ ['running','queued'].includes(row.state) ? '等待检查结果' : row.message || '—' }}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <p>时间均为北京时间。不同来源独立更新，扫描件、条号不连续或未能拆分的页面需核对。条约目录附官方原件链接。法院原文索引只记录标题、发布日期和原文链接，不计入站内案例数。</p>
      <details v-if="info.reviews?.length">
        <summary>待复核原文（最近 {{ info.reviews.length }} 项）</summary>
        <ul>
          <li v-for="row in info.reviews" :key="row.sourceUrl">
            {{ names[row.feed] }} ·
            <a v-if="official(row.sourceUrl)" :href="row.sourceUrl" target="_blank" rel="noopener noreferrer">{{ row.title }} ↗</a>
            <span v-else>{{ row.title }}</span>
          </li>
        </ul>
      </details>
    </template>
  </section>
</template>

<script setup>
import { computed, ref, onMounted, onBeforeUnmount } from 'vue'
import { ElMessage } from 'element-plus'
import { libraryApi } from '@/api'

const metrics = { editions: '法规版本', articles: '编号条文', activeCases: '在架案例', links: '法院原文索引', pending: '待补录', reviews: '待复核' }
const report = ref(null), checking = ref(false), checkedAt = ref('')
async function inspect() {
  checking.value = true
  report.value = null
  try {
    report.value = await libraryApi.quality()
    checkedAt.value = new Date().toLocaleString('zh-CN', {timeZone:'Asia/Shanghai'})
  } catch {
    ElMessage.error('资料质检未完成，请稍后重试')
  } finally {
    checking.value = false
  }
}

const emit = defineEmits(['updated'])
const info = ref(null), expanded = ref(false), failure = ref(false), sending = ref(false)
const names = { national: '国家法律法规数据库', local: '地方性法规', rules: '国家网信办规章', treaties: '外交部条约目录',
  jiangsu: '江苏法院网原文索引', ipc: '最高法知产法庭原文索引',
  guidance: '最高法指导性案例', court: '最高法典型案例', notices: '最高法不再参照通知', procuratorial: '最高检指导性案例', spp: '最高检典型案例' }
const labels = { running: '检查中', queued: '已排队', success: '已检查', interrupted: '中断待重试', partial: '部分待重试', error: '待重试' }
const sortedFeeds = computed(() => Object.keys(names).map(key => info.value?.feeds.find(f => f.feed === key)).filter(Boolean))
const busy = computed(() => sortedFeeds.value.some(f => ['running','queued'].includes(f.state)))
const isDelayed = f => ['error','interrupted','partial'].includes(f.state)
const delayed = computed(() => sortedFeeds.value.filter(isDelayed).length)
function stamp(value) {
  return value ? new Date(Date.parse(value) + 8 * 3600000).toISOString().slice(0, 16).replace('T', ' ') : '—'
}
function official(url) {
  try {
    const u = new URL(url)
    return u.protocol === 'https:' && !u.username && !u.password && !u.port &&
      ['www.court.gov.cn', 'www.spp.gov.cn', 'flk.npc.gov.cn', 'www.cac.gov.cn', 'treaty.mfa.gov.cn', 'www.jsfy.gov.cn', 'ipc.court.gov.cn'].includes(u.hostname)
  } catch { return false }
}

let timer, stopped = false, version = 0
async function refresh(request = false) {
  clearTimeout(timer)
  const current = ++version
  const wasBusy = busy.value
  sending.value = request
  try {
    const value = await (request ? libraryApi.sync() : libraryApi.status())
    if (current !== version || stopped) return
    info.value = value
    failure.value = false
    if (request) {
      expanded.value = true
      if (value.queued) ElMessage.success('已提交检查，结果将在此自动刷新')
      else ElMessage.info('两分钟内已检查过这些来源')
    }
    if (wasBusy && !busy.value) emit('updated')
  } catch {
    if (current === version) failure.value = true
  } finally {
    if (!stopped && current === version) {
      sending.value = false
      timer = setTimeout(() => refresh(), busy.value && info.value?.online ? 4000 : 60000)
    }
  }
}
onMounted(() => refresh())
onBeforeUnmount(() => { stopped = true; clearTimeout(timer) })
</script>

<style scoped>
.quality { margin-top:16px; background:white; padding:14px; border:1px solid #d5e8e5; border-radius:8px }
.metrics { display:grid; grid-template-columns:repeat(auto-fit,minmax(115px,1fr)); gap:12px; margin:12px 0 }
.metrics div { padding:12px; background:#f0f8f6; border-radius:8px; color:#375853 }
.metrics b { display:block; font-size:21px; color:#00665d; margin-top:6px }
.library-updates { padding: 16px 18px; margin: 14px 0 20px; background: #f4f9f8; border: 1px solid #d8e8e4; border-radius: 10px; color: #264d46; }
.sync-head, .buttons { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; }
.buttons .el-button { margin: 0; }
h3 { margin: 0; font-size: 16px; }
p, details { color: #516962; margin: 6px 0 0; line-height: 1.6; font-size: 13px; }
.delayed { color: #9a510b; }
.table-wrap { overflow: auto; margin-block: 15px 8px; }
table { background: #fff; width: 100%; text-align: left; font-size: 12px; line-height: 1.5; border-spacing: 0; }
td, th { padding: 9px; border-bottom: 1px solid #e1ebe6; white-space: nowrap; }
td:last-child { white-space: normal; min-width: 150px; }
thead th { background: #e6efec; }
summary { cursor: pointer; font-weight: 600; }
a { color: #096957; }
ul { padding-inline-start: 18px; }
</style>
