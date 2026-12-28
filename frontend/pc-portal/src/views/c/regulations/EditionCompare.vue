<template>
  <section v-if="others.length" class="editions">
    <span v-if="!paired">收录 {{ law.editions.length }} 个版本</span>
    <select v-if="!paired" v-model="choice" aria-label="选择另一版本">
      <option v-for="row in others" :key="row.id" :value="String(row.id)">
        {{ row.publishDate }} 公布 · {{ row.editionLabel || row.status || '收录版本' }}
      </option>
    </select>
    <el-button type="primary" size="small" :disabled="!choice" @click="compare">{{ paired ? '对照两个日期的条文' : '版本对照' }}</el-button>
    <el-button v-if="!paired" link type="primary" size="small" :disabled="!choice" @click="open">阅读该版</el-button>
    <el-dialog v-model="visible" title="版本对照" width="min(1120px, 96vw)" top="3vh" append-to-body
      destroy-on-close @closed="reset" class="edition-dialog">
      <div class="comparison" v-loading="loading">
        <h3>{{ law.title }}</h3>
        <p class="notice">按相同条号并排显示。修订可能调整条号，同号条文的内容和适用范围可能不同，请以官方原文为准。</p>
        <el-empty v-if="failed" :description="paired ? '版本未能核实，请重新查询' : '另一版本未能加载，原版本仍可阅读'">
          <el-button type="primary" plain @click="compare">重新加载</el-button>
        </el-empty>
        <template v-else-if="pair">
          <div class="version-head">
            <div v-for="version in pair" :key="version.id">
              <strong>{{ version.publishDate }} 公布</strong>
              <span>{{ version.editionLabel || version.status }}</span>
              <span v-if="version.effectiveDate">{{ version.effectiveDate }} 施行</span>
              <a v-if="regulationSource(version.sourceUrl)" :href="regulationSource(version.sourceUrl).href"
                target="_blank" rel="noopener noreferrer">来源原文 ↗</a>
            </div>
          </div>
          <div v-if="!rows" class="notice">两个版本的条号无法唯一对应。请分别打开原文核对。</div>
          <template v-else>
            <div class="tools">
              <div class="summary">共 {{ rows.length }} 项，{{ changedCount }} 项文本或条号有差异</div>
              <el-checkbox v-model="changesOnly">只看差异</el-checkbox>
              <el-input v-model="query" size="small" clearable aria-label="筛选对照条文" placeholder="条号或正文，如 47" />
            </div>
            <div class="side-hint">红色标记较早版本的不同文字，绿色标记较晚版本的不同文字。长段落仅并排展示。</div>
            <div class="comparison-list" ref="list">
              <el-empty v-if="!filtered.length" :description="changesOnly && !query ? '按条号对照未发现文字差异' : '没有匹配的条文'">
                <el-button link type="primary" @click="clear">显示全部</el-button>
              </el-empty>
              <article v-for="row in shown" :key="row.key">
                <h4>{{ row.number }}
                  <small :class="{ changed: row.changed }">{{ !row.before ? '仅较晚版本有此条号' : !row.after ? '仅较早版本有此条号' : row.changed ? '文字不同' : '文字相同' }}</small>
                </h4>
                <div class="parallel">
                  <div v-for="(side, index) in ['before', 'after']" :key="side" :class="side">
                    <strong>{{ pair[index].publishDate }} 公布</strong>
                    <p v-if="row[side]"><span v-for="(part, i) in row.fragments[side]" :key="i"
                      :class="{ added: part.added, removed: part.removed }">{{ part.value }}</span></p>
                    <p v-else class="absent">该版本未收录此条号</p>
                    <button v-if="row.sameText?.[side]" type="button" class="same-text" @click="query = row.sameText[side]">
                      相同正文见{{ index ? '较早' : '较晚' }}版本{{ row.sameText[side] }} ›
                    </button>
                  </div>
                </div>
              </article>
            </div>
            <el-pagination v-if="filtered.length > size" background layout="prev, pager, next" :pager-count="5"
              v-model:current-page="page" :page-size="size" :total="filtered.length" />
          </template>
        </template>
      </div>
    </el-dialog>
  </section>
</template>

<script setup>
import { computed, nextTick, ref, watch } from 'vue'
import { regulationApi } from '@/api'
import { regulationSource } from '@/utils/regulation'
import { alignEditions, compareText, filterComparison } from '@/utils/editionCompare'

const props = defineProps({ paired: Boolean, law: { type: Object, required: true } })
const emit = defineEmits(['read'])
const others = computed(() => (props.law.editions || []).filter(row => String(row.id) !== String(props.law.id)))
const choice = ref(String(others.value[0]?.id || ''))
const visible = ref(false), loading = ref(false), failed = ref(false)
const base = ref(null), selected = ref(null), list = ref(null)
const query = ref(''), changesOnly = ref(true), page = ref(1)
const size = 8
let version = 0

const pair = computed(() => selected.value
  ? [base.value || props.law, selected.value].sort((a, b) => String(a.publishDate).localeCompare(String(b.publishDate))) : null)
const rows = computed(() => pair.value ? alignEditions(...pair.value) : null)
const changedCount = computed(() => rows.value?.filter(r => r.changed).length || 0)
const filtered = computed(() => filterComparison(rows.value || [], query.value, changesOnly.value))
const shown = computed(() => filtered.value.slice((page.value - 1) * size, page.value * size)
  .map(row => ({ ...row, fragments: compareText(row) })))

function reset() {
  ++version
  selected.value = null
  loading.value = failed.value = false
  query.value = ''
  changesOnly.value = true
  page.value = 1
}
function open() {
  const row = others.value.find(r => String(r.id) === choice.value)
  if (row) emit('read', row.id)
}
function clear() {
  query.value = ''
  changesOnly.value = false
}
async function compare() {
  const current = ++version
  const id = choice.value
  if (!others.value.some(r => String(r.id) === id)) return
  visible.value = loading.value = true
  failed.value = false
  selected.value = null
  try {
    const [original, data] = await Promise.all([
      props.paired ? regulationApi.getDetail(props.law.id) : props.law,
      regulationApi.getDetail(id)
    ])
    if (current !== version || !visible.value) return
    if (!data || String(data.id) !== id || data.title !== props.law.title || data.lawType !== props.law.lawType) {
      failed.value = true
      return
    }
    if (props.paired && (!original || original.id !== props.law.id || original.title !== props.law.title ||
        original.lawType !== props.law.lawType || original.revision !== props.law.revision ||
        data.revision !== others.value[0].revision ||
        (original.lawType === '地方性法规' && original.issuingAuthority !== data.issuingAuthority))) {
      failed.value = true
      return
    }
    base.value = original
    selected.value = data
  } catch {
    if (current === version) failed.value = true
  } finally {
    if (current === version) loading.value = false
  }
}
watch([query, changesOnly], () => { page.value = 1 })
watch([query, changesOnly, page], () => nextTick(() => { if (list.value) list.value.scrollTop = 0 }))
</script>

<style scoped>
.editions { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; margin: 10px 0; font-size: 13px; color: #395d55; }
.editions .el-button + .el-button { margin: 0; }
.editions select { padding: 5px 8px; background: white; border: 1px solid #c8dcd7; border-radius: 6px; color: #163d37; max-width: 100%; }
.comparison { min-height: 180px; color: #163e36; }
.comparison h3 { margin: 0; font-size: 18px; overflow-wrap: anywhere; }
.notice, .side-hint { line-height: 1.6; color: #5a6b69; font-size: 13px; margin: 6px 0 12px; }
.version-head, .parallel { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 14px; }
.version-head > div { display: flex; flex-wrap: wrap; align-items: center; gap: 5px 12px; padding: 11px 14px; border-radius: 8px; font-size: 12px; background: #f2f4f4; }
.version-head > div:last-child { background: #e8f5f1; }
.version-head strong { width: 100%; font-size: 15px; }
.version-head a { color: #006a5a; }
.tools { display: flex; align-items: center; gap: 8px 16px; flex-wrap: wrap; padding-top: 10px; font-size: 13px; }
.summary { margin-right: auto; }
.tools .el-input { width: min(205px, 100%); }
.side-hint { font-size: 12px; }
.comparison-list { max-height: 48vh; overflow-y: auto; overscroll-behavior: contain; }
.comparison-list h4 { margin: 0; background: #f2f6f5; padding: 9px 12px; }
.comparison-list small { font-size: 12px; color: #5f706b; margin-left: 8px; font-weight: 400; }
.comparison-list small.changed { color: #8d5214; }
.parallel > div { padding: 10px 12px 16px; }
.parallel > div + div { border-left: 1px solid #e4ece9; }
.parallel strong { display: none; }
.parallel p { color: #233d38; margin: 0; line-height: 1.8; font-size: 14px; white-space: pre-wrap; overflow-wrap: anywhere; }
.removed { background: #ffe3e1; color: #912721; font-weight: 500; }
.added { background: #d2f6df; color: #035630; font-weight: 600; }
.same-text { display: block; margin: 8px 0 0; background: #edf6f3; color: #006755; padding: 6px 9px; border: 0; border-radius: 5px; cursor: pointer; font-size: 13px; }
.same-text:hover, .same-text:focus-visible { text-decoration: underline; }
.parallel .absent { color: #7c8482; font-style: italic; }
.el-pagination { justify-content: center; margin-top: 12px; }
@media(max-width: 700px) {
  .version-head { gap: 6px; }
  .version-head > div { padding: 8px; }
  .version-head strong { font-size: 12px; }
  .parallel { display: block; }
  .parallel strong { display: block; font-size: 12px; color: #44645e; margin-bottom: 5px; }
  .parallel > div + div { border-left: 0; border-top: 1px dashed #c8dcd7; }
  .tools { gap: 2px 9px; }
  .summary { width: 100%; }
  .tools .el-input { flex: 1; min-width: 115px; }
  .comparison-list { max-height: 41vh; }
  .el-pagination { --el-pagination-button-width: 28px; }
}
</style>
