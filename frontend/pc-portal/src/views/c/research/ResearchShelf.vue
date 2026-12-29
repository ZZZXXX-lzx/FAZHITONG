<template>
  <div class="shelf" :class="{ compact: caseId }">
    <nav v-if="!caseId" class="folders fzt-panel" aria-label="资料分组">
      <div class="fzt-heading">
        <h2>资料分组</h2>
        <el-button link :icon="Refresh" aria-label="刷新资料夹" :loading="loading || fetching" @click="refresh()" />
      </div>
      <el-button v-if="failed" link type="primary" @click="loadFolders">分组加载失败，点击重试</el-button>
      <div v-else class="groups">
        <button type="button" :aria-pressed="selected === null" @click="choose(null)">
          <el-icon><Collection /></el-icon>全部资料 <span>{{ folderTotal }}</span>
        </button>
        <button v-for="folder in folders" :key="folder.name" type="button" :aria-pressed="selected === folder.name"
          @click="choose(folder.name)">
          <el-icon><Folder /></el-icon>{{ folder.name || '未分组' }} <span>{{ folder.total }}</span>
        </button>
      </div>
      <p class="fzt-sub">保存资料或编辑批注时可新建分组。</p>
    </nav>
    <section class="fzt-panel collection" aria-label="研究资料">
      <div class="fzt-heading">
        <h2>{{ caseId ? picking ? '从资料夹选取' : '本案研究资料' : selected === null ? '全部资料' : selected || '未分组' }}
          <span v-if="!loading && !error" class="count">{{ total }} 份</span>
        </h2>
        <div v-if="caseId" class="fzt-actions">
          <router-link to="/research">我的资料夹</router-link>
          <el-button type="primary" size="small" :disabled="busy" @click="toggle">{{ picking ? '返回本案' : '关联资料' }}</el-button>
        </div>
        <el-checkbox v-else v-model="attention" @change="search">仅看有变动或不可用</el-checkbox>
      </div>
      <form class="search" @submit.prevent="search">
        <el-select v-model="kind" aria-label="按类型筛选研究资料" @change="search">
          <el-option label="全部类型" value="ALL" />
          <el-option v-for="(title, code) in sourceTypes" :key="code" :value="code" :label="title" />
        </el-select>
        <el-input v-model="keyword" clearable aria-label="搜索标题或批注" placeholder="搜索标题或批注" maxlength="120" @clear="search" />
        <el-button native-type="submit" :icon="Search" aria-label="搜索研究资料" />
      </form>
      <div v-loading="loading" class="results">
        <el-button v-if="error" link type="primary" @click="load()">资料加载失败，点击重试</el-button>
        <el-empty v-else-if="!loading && !rows.length" :description="empty" :image-size="65">
          <el-button v-if="applied || attention || kind !== 'ALL'" plain @click="clear">清除筛选</el-button>
          <router-link v-else-if="!caseId || picking" to="/regulations">进入法规库，保存资料 ›</router-link>
        </el-empty>
        <article v-for="row in rows" :key="row.id" :aria-label="row.title || row.savedTitle">
          <div class="meta">
            <span class="type" :class="row.kind">{{ sourceTypes[row.kind] }}</span>
            <span>{{ row.folder || '未分组' }}</span>
            <span v-if="row.state === 'UNAVAILABLE'" class="removed">来源不可用</span>
            <span v-else-if="row.state === 'CHANGED'" class="warning">库内资料有变动</span>
            <time>{{ recordTime(row.updateTime) }} 更新</time>
          </div>
          <h3 v-if="row.state === 'UNAVAILABLE'">{{ row.savedTitle }}</h3>
          <h3 v-else><button type="button" @click="reader.open(row)">{{ row.title }}</button></h3>
          <p v-if="row.state === 'UNAVAILABLE'" class="fzt-sub">资料已撤下或不存在，仍可整理自己的批注。</p>
          <template v-else>
            <p class="fzt-sub">{{ row.origin }} {{ sourceLabel(row.kind, row) }}</p>
            <p v-if="row.excerpt && !caseId" class="excerpt">{{ row.excerpt }}</p>
          </template>
          <div v-if="row.note" class="annotation"><span>我的批注</span><p>{{ row.note }}</p></div>
          <div class="fzt-actions">
            <el-button v-if="row.state !== 'UNAVAILABLE'" type="primary" link @click="reader.open(row)">
              {{ row.state === 'CHANGED' ? '查看变动' : '查看资料' }}
            </el-button>
            <template v-if="caseId">
              <el-button v-if="picking" type="primary" plain size="small" :disabled="busy" @click="link(row)">关联本案</el-button>
              <el-button v-else link :disabled="busy" @click="remove(row)">移出本案</el-button>
            </template>
            <template v-else>
              <el-button link type="primary" :disabled="busy" @click="editor.open(row.kind, row.targetId, row.title || row.savedTitle, row)">编辑批注</el-button>
              <el-button link :disabled="busy" @click="remove(row)">删除资料</el-button>
            </template>
          </div>
        </article>
      </div>
      <el-pagination v-if="total > size" small layout="prev, pager, next" :page-size="size" :current-page="page" :total="total"
        :pager-count="5" @current-change="load" />
    </section>
    <ResearchSource ref="reader" @changed="refresh" />
    <ResearchEditor v-if="!caseId" ref="editor" @changed="refresh" />
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { Collection, Folder, Refresh, Search } from '@element-plus/icons-vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { usePagedQuery } from '@/composables/usePagedQuery'
import { recordTime } from '@/composables/useDocumentRecords'
import { researchApi } from '@/api'
import { sourceLabel, sourceTypes } from '@/utils/research'
import ResearchEditor from './ResearchEditor.vue'
import ResearchSource from './ResearchSource.vue'

const props = defineProps({ caseId: Number })
const reader = ref(null), editor = ref(null), busy = ref(false), picking = ref(false)
const selected = ref(null), folders = ref([]), fetching = ref(false), failed = ref(false)
const keyword = ref(''), applied = ref(''), kind = ref('ALL'), attention = ref(false)
const folderTotal = computed(() => folders.value.reduce((sum, group) => sum + group.total, 0))
const { load, rows, page, size, total, loading, error } = usePagedQuery(params => researchApi.list({
  ...params, keyword: applied.value || undefined, kind: kind.value === 'ALL' ? undefined : kind.value,
  folder: selected.value || undefined, unfiled: selected.value === '', attention: attention.value,
  caseId: props.caseId, excludeLinked: picking.value,
}), props.caseId ? 4 : 8)
const empty = computed(() => {
  if (attention.value || applied.value || kind.value !== 'ALL') return '未找到符合条件的资料'
  if (props.caseId) return picking.value ? '暂无更多可关联的资料' : '尚未关联资料，可从个人资料夹中选取'
  return '从案例或法规详情保存资料，可添加分组和批注'
})
let epoch = 0, active = true

async function loadFolders() {
  if (props.caseId || !active) return
  const current = ++epoch
  fetching.value = true
  try {
    const result = await researchApi.folders()
    if (epoch !== current) return
    folders.value = result
    failed.value = false
    if (selected.value !== null && !result.some(folder => folder.name === selected.value)) choose(null)
  } catch { if (epoch === current) failed.value = true }
  finally { if (epoch === current) fetching.value = false }
}

function search() { applied.value = keyword.value.trim(); load(1) }
function choose(name) { selected.value = name; search() }
function clear() { keyword.value = ''; kind.value = 'ALL'; attention.value = false; search() }
function refresh() { load(); loadFolders() }
function toggle() { picking.value = !picking.value; clear() }

async function link(row) {
  if (!active || busy.value) return
  busy.value = true
  try {
    await researchApi.link(row.id, props.caseId)
    if (active) { ElMessage.success('已关联到本案'); await load() }
  } catch (e) {
    if (active && [404, 409].includes(e.response?.status)) refresh()
  } finally { busy.value = false }
}

async function remove(row) {
  if (busy.value) return
  busy.value = true
  try {
    const msg = props.caseId ? '移出后，这份资料和批注仍会保存在个人资料夹。' : '将删除个人批注，并解除全部案件关联。库内原始资料仍会保留。'
    await ElMessageBox.confirm(msg, props.caseId ? '移出本案' : '删除研究资料', {
      confirmButtonText: props.caseId ? '移出' : '确认删除', cancelButtonText: '取消',
    })
    if (!active) return
    if (props.caseId) await researchApi.unlink(row.id, props.caseId)
    else await researchApi.remove(row)
    if (active) refresh()
  } catch (e) {
    if (active && [404, 409].includes(e?.response?.status)) refresh()
  } finally { busy.value = false }
}

onMounted(refresh)
onBeforeUnmount(() => { active = false; epoch++ })
defineExpose({ refresh })
</script>

<style scoped>
.shelf { display: grid; grid-template-columns: 240px minmax(0, 1fr); gap: 18px; align-items: start; overflow-wrap: anywhere; }
.compact { display: block; min-width: 0; }
h2 { font-size: 18px; }
.folders { padding: 18px; }
.groups { display: grid; gap: 5px; max-height: 60vh; overflow-y: auto; }
.groups button { display: grid; align-items: center; grid-template-columns: 20px minmax(0, 1fr) auto; gap: 6px; padding: 11px; color: var(--ink); background: white; border: none; border-radius: 8px; font-size: 14px; text-align: left; overflow-wrap: anywhere; }
.groups button[aria-pressed=true] { color: white; background: var(--deep); }
.groups button:hover:not([aria-pressed=true]) { background: var(--paper); }
.groups span { font-size: 13px; }
.folders p { margin-top: 16px; }
.count { color: var(--muted); font-size: 13px; font-weight: 400; margin-left: 8px; }
.search { display: grid; grid-template-columns: 125px minmax(0, 1fr) 44px; gap: 8px; }
.results { margin-top: 18px; min-height: 120px; }
article { border-top: 1px solid var(--line); padding: 19px 0; }
article:last-child { padding-bottom: 4px; }
article .fzt-actions { margin-top: 14px; gap: 16px; }
h3 { font-size: 17px; margin: 8px 0 4px; }
h3 button { color: var(--deep); text-align: left; padding: 0; background: none; border: none; font-weight: 650; overflow-wrap: anywhere; }
h3 button:hover { color: var(--green); text-decoration: underline; }
.meta { display: flex; align-items: center; color: var(--muted); gap: 6px 12px; font-size: 13px; flex-wrap: wrap; }
time { margin-left: auto; font-size: 12px; }
.meta .type, .warning, .removed { background: #e4f4ee; color: var(--green); font-weight: 550; border-radius: 5px; padding: 2px 9px; }
.meta .CASE { background: #ebf2fb; color: #315c8a; }
.meta .REGULATION { color: #845d26; background: #fdf3e3; }
.meta .warning { color: #8d4707; background: #ffefcb; }
.meta .removed { color: #a02a19; background: #fbeae6; }
.excerpt { margin-top: 9px; font-size: 14px; line-height: 1.7; color: #405754; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
.annotation { display: flex; gap: 10px; align-items: baseline; padding: 11px 14px; font-size: 14px; margin-top: 12px; border-radius: 7px; background: #f1f7f5; }
.annotation span { color: var(--green); font-size: 13px; flex-shrink: 0; font-weight: 600; }
.annotation p { white-space: pre-wrap; max-height: 140px; overflow: auto; }
.el-pagination { margin-top: 16px; }
.compact a { font-size: 14px; }
@media (max-width: 800px) {
  .shelf { grid-template-columns: minmax(0, 1fr); gap: 12px; }
  .groups { display: flex; flex-wrap: wrap; overflow: auto; max-height: 135px; padding: 2px 0; }
  .groups button { display: flex; flex-shrink: 0; padding: 7px 10px; max-width: 100%; }
  .folders { padding: 14px 16px; }
  .folders p { display: none; }
  .fzt-heading { margin-bottom: 12px; gap: 6px; }
}
@media (max-width: 530px) {
  .search { grid-template-columns: 104px minmax(0, 1fr) 34px; gap: 6px; }
  .search :deep(.el-input__wrapper), .search :deep(.el-select__wrapper) { padding-inline: 7px; }
  .annotation { display: block; }
  .annotation p { margin-top: 4px; }
  .meta time { margin-left: 0; }
  .meta { gap: 6px; }
}
@media (max-width: 375px) {
  .search { grid-template-columns: minmax(0, 1fr) 42px; gap: 8px; }
  .search .el-select { grid-column: 1 / -1; }
}
</style>
