<template>
  <el-button v-if="record" size="small" type="primary" plain :disabled="added" @click="addCase">
    {{ added ? '已加入检索报告' : '加入检索报告' }}
  </el-button>
  <template v-else>
    <el-button class="report-entry" size="small" @click="visible = true">检索报告（{{ draft.items.length }}）</el-button>
    <el-dialog v-model="visible" title="检索报告" append-to-body width="min(740px, 94vw)" top="5vh" destroy-on-close>
      <div class="report" tabindex="0" aria-label="报告材料与设置">
        <p v-if="!user.token">材料仅保留在本标签页。刷新、关闭或切换账号前请先导出。</p>
        <section v-else class="cloud">
          <strong>个人账号草稿 · {{ draft.paused ? '已暂停' : draft.revision ? '自动保存已开启' : '本页编辑' }}</strong>
          <p>{{ draft.paused ? '恢复会提交本页修改，并核对账号草稿是否有更新。' : draft.revision ? '修改后约 1 秒保存。换设备请先读取，清空本页会断开同步。' : '每个账号一份。保存后会上传报告和选中材料，最多 200 份、1 MB。' }}</p>
          <div class="tools">
            <button :disabled="draft.syncing || checking || !hasContent" @click="draft.sync('save')">{{ draft.paused ? '保存并恢复同步' : draft.revision ? '立即保存' : '保存并开启自动保存' }}</button>
            <button :disabled="draft.syncing || checking" @click="restore">读取账号草稿</button>
            <button v-if="draft.revision && !draft.paused" :disabled="draft.syncing" @click="draft.pause()">暂停同步</button>
            <button v-if="draft.revision" :disabled="draft.syncing" @click="removeCloud">删除账号草稿</button>
          </div>
          <p role="status" :class="{ warning: draft.dirty }">{{ draft.syncing ? '同步中…' : draft.message }}</p>
        </section>
        <ReportArchive v-if="user.token" :checking="checking" />
        <ReportReview v-if="user.token" />
        <div class="tools">
          <router-link to="/regulations" @click="visible = false">去选法条 →</router-link>
          <router-link to="/cases" @click="visible = false">去选案例 →</router-link>
        </div>
        <label>报告标题<input v-model.trim="draft.name" placeholder="法律检索报告" maxlength="80" /></label>
        <label>核对日期（可选）<input type="date" v-model="draft.date" /></label>
        <div v-if="laws.length">
          <el-button :disabled="!validDay(draft.date)" :loading="checking" @click="checkAll">批量核验法规版本</el-button>
          <p role="status">{{ draft.date ? '当前日期已查询 ' + checked + ' / ' + laws.length + ' 份法规' : '请选择核对日期，再查询各法规的收录版本。' }}</p>
        </div>
        <label>研究说明<textarea rows="2" maxlength="4000" v-model="draft.notes" placeholder="记录检索范围、争议焦点和初步意见" /></label>
        <p v-if="!draft.items.length">打开法规详情勾选条文，或在案例详情点击“加入检索报告”。</p>
        <p v-else role="status">{{ draft.items.length }} 份材料 · {{ flagged }} 份待核对。日期提示不能证明效力或适用性。</p>
        <article v-for="(entry,i) in draft.items" :key="entry.key">
          <strong>{{ i + 1 }}. {{ entry.title }}</strong>
          <p v-if="entry.law">发布 {{ entry.law.publishDate || '未标注' }} · 生效或施行 {{ entry.law.effectiveDate || '未标注' }} · {{ entry.law.editionLabel || entry.law.status || '版本未标注' }} · {{ entry.articles.length }} 条</p>
          <p v-else>{{ entry.info }}</p>
          <a v-if="source(entry)" :href="source(entry)" target="_blank" rel="noopener noreferrer">核对原文 ↗</a>
          <p v-else-if="entry.source">{{ entry.source }}</p>
          <p class="warning" v-if="flags(entry).length">待核对 · {{ flags(entry).join('、') }}</p>
          <template v-if="entry.law">
            <p v-if="entry.check?.date === draft.date && entry.check.detail">{{ entry.check.detail }}</p>
            <router-link target="_blank" :to="{ path: '/law-timeline', query: { id: entry.law.id, date: draft.date || undefined } }">查看版本时间线 ↗</router-link>
          </template>
          <div class="tools">
            <button :disabled="i === 0" @click="move(i,-1)">上移</button>
            <button :disabled="i === draft.items.length - 1" @click="move(i,1)">下移</button>
            <button @click="draft.items.splice(i,1)">移除材料</button>
          </div>
          <details v-if="entry.law">
            <summary>查看或移除条文</summary>
            <p v-for="(row,j) in entry.articles" :key="row.id">
              <button :aria-label="'移除' + row.articleNo" @click="entry.articles.length === 1 ? draft.items.splice(i,1) : entry.articles.splice(j,1)">{{ row.articleNo }} ×</button>
              {{ row.content }}
            </p>
          </details>
          <div v-else class="tools">
            <label v-for="part in entry.parts" :key="part.label"><input type="checkbox" v-model="part.included" />{{ part.label }}</label>
            <span v-if="!entry.parts.some(p => p.included)">仅列案例信息和出处</span>
          </div>
        </article>
        <details v-if="draft.items.length"><summary>预览报告正文</summary><pre>{{ content }}</pre></details>
      </div>
      <template #footer>
        <div class="tools">
          <el-popconfirm title="清空材料和研究说明？" confirm-button-text="清空" cancel-button-text="取消" @confirm="draft.clear()">
            <template #reference><el-button :disabled="draft.syncing">清空报告</el-button></template>
          </el-popconfirm>
          <el-button type="primary" :loading="busy" :disabled="checking || !draft.items.length" @click="save">导出 Word</el-button>
        </div>
      </template>
    </el-dialog>
  </template>
</template>

<script setup>
import { computed, ref } from 'vue'
import { ElMessage } from 'element-plus'
import ReportArchive from './ReportArchive.vue'
import ReportReview from './ReportReview.vue'
import { useUserStore } from '@/store/user'
import { useSearchReport } from '@/store/searchReport'
import { regulationApi } from '@/api'
import { validDay } from '@/utils/lawTimeline'
import { checkEdition, caseEntry, reportContent, reviewFlags } from '@/utils/searchReport'
import { regulationSource } from '@/utils/regulation'
import { buildDocx, downloadBlob } from '@/utils/docx'

const props = defineProps({ record: Object, title: String, facts: String, url: String, number: String })
const draft = useSearchReport()
const user = useUserStore()
const hasContent = computed(() => !!(draft.items.length || draft.name || draft.notes || draft.date))
function restore() {
  if (!hasContent.value || window.confirm('读取将替换本页报告并开启自动保存。未保存的内容会丢失，继续吗？')) draft.sync('load')
}
function removeCloud() {
  if (window.confirm('删除账号草稿并停止同步？本页内容仍保留。')) draft.sync('delete')
}
const visible = ref(false)
const busy = ref(false)
const checking = ref(false)
const laws = computed(() => draft.items.filter(e => e.law))
const checked = computed(() => laws.value.filter(e => e.check?.date === draft.date && !e.check.failed).length)
async function checkAll() {
  const date = draft.date
  if (!validDay(date) || checking.value) return
  checking.value = true
  try {
    const pending = laws.value
    for (const entry of pending) delete entry.check
    for (const entry of pending) {
      if (date !== draft.date || !visible.value) break
      if (!draft.items.includes(entry)) continue
      try {
        const rows = await regulationApi.timeline({ id: entry.law.id })
        if (date !== draft.date || !visible.value) break
        entry.check = checkEdition(entry, rows, date)
      } catch {
        if (date !== draft.date || !visible.value) break
        entry.check = { date, failed: true, warning: '版本查询失败，请重试' }
      }
    }
  } finally {
    checking.value = false
  }
}
const added = computed(() => draft.items.some(r => r.key === 'case:' + props.record?.id))
const source = entry => regulationSource(entry.law?.sourceUrl || entry.source)?.href
const flags = entry => reviewFlags(entry, draft.items, draft.date)
const flagged = computed(() => draft.items.filter(r => flags(r).length).length)
const content = computed(() => reportContent(draft.items, draft.date, draft.notes))
function addCase() {
  if (added.value) return
  draft.items.push(caseEntry(props.record, props.title, props.facts, props.url, props.number))
  ElMessage.success('案例已加入本页检索报告')
}
function move(i, step) {
  const [item] = draft.items.splice(i, 1)
  draft.items.splice(i + step, 0, item)
}
async function save() {
  busy.value = true
  try {
    const title = draft.name.trim() || '法律检索报告'
    const file = await buildDocx(title, content.value)
    downloadBlob(file, title.replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').slice(0, 50) + '.docx')
  } catch {
    ElMessage.error('报告导出失败，材料仍保留，请重试')
  } finally {
    busy.value = false
  }
}
</script>

<style scoped>
.cloud { padding:12px; border-radius:8px; background:#eff8f5; }
.report-entry { margin:6px; }
.report { max-height:calc(88dvh - 125px); min-height:110px; overflow:auto; padding-right:4px; display:grid; gap:12px; color:#254841; overflow-wrap:anywhere; }
.report > * { min-width:0; }
.report p { margin:4px 0; line-height:1.65; }
.report input:not([type=checkbox]),textarea { display:block; font:inherit; padding:8px; border:1px solid #cadbd7; border-radius:6px; width:100%; box-sizing:border-box; min-width:0; margin-top:4px; }
article { padding:12px; border:1px solid #d8e8e2; border-radius:8px; }
.warning { color:#924600; background:#fff5df; padding:6px; }
.tools { display:flex; gap:8px 12px; align-items:center; flex-wrap:wrap; }
.report button,summary,.report a { color:#00675d; background:none; cursor:pointer; border:0; padding:5px 0; font:inherit; }
.report button:disabled { color:#818c89; cursor:default; }
pre { white-space:pre-wrap; font:inherit; max-height:40vh; overflow:auto; }
</style>
