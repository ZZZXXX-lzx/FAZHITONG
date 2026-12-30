<template>
  <div class="excerpt">
    <button type="button" :disabled="!remaining" @click="includeMatches">
      加入匹配条文<span v-if="remaining">（{{ remaining }}）</span>
    </button>
    <span role="status">已选 {{ selected.length }} 条</span>
    <template v-if="selected.length">
      <button type="button" @click="review = !review" :aria-expanded="review">{{ review ? '收起已选' : '查看已选' }}</button>
      <button type="button" @click="addToReport">加入检索报告</button>
      <button type="button" @click="copy">复制摘录</button>
      <button type="button" @click="download">导出 TXT</button>
      <button type="button" @click="clear">清空已选</button>
      <div v-if="review" class="chosen">
        <button v-for="row in selected" :key="row.id" type="button" @click="remove(row)"
          :aria-label="'移除' + row.articleNo">{{ row.articleNo }} ×</button>
      </div>
      <small>按原文顺序摘录，关闭详情后清空。{{ missing ? '部分条文缺少正文，请核对原文。' : '' }}</small>
    </template>
  </div>
</template>

<script setup>
import { computed, ref } from 'vue'
import { ElMessage } from 'element-plus'
import { useSearchReport } from '@/store/searchReport'
import { articleExcerpt } from '@/utils/regulation'

const props = defineProps({ law: Object, articles: Array, matches: Array })
const ids = defineModel({ type: Set, required: true })
const review = ref(false)
const selected = computed(() => props.articles.filter(row => ids.value.has(row.id)))
const missing = computed(() => selected.value.some(row => !row.content?.trim()))
const remaining = computed(() => props.matches.filter(row => row.id && !ids.value.has(row.id)).length)
function includeMatches() {
  ids.value = new Set([...ids.value, ...props.matches.map(row => row.id).filter(Boolean)])
}
function remove(row) {
  const next = new Set(ids.value)
  next.delete(row.id)
  ids.value = next
}
function clear() {
  ids.value = new Set()
  review.value = false
}
const draft = useSearchReport()
function addToReport() {
  try {
    draft.addArticles(props.law, props.articles, ids.value)
    ElMessage.success('已合并到检索报告，重复条文只保留一次')
  } catch (error) {
    ElMessage.warning(error.message)
  }
}
async function copy() {
  if (missing.value) return ElMessage.warning('请先移除正文缺失的条文')
  try {
    await navigator.clipboard.writeText(articleExcerpt(props.law, selected.value))
    ElMessage.success('已复制条文和出处')
  } catch {
    ElMessage.warning('无法写入剪贴板，请导出 TXT')
  }
}
function download() {
  if (missing.value) return ElMessage.warning('请先移除正文缺失的条文')
  const text = articleExcerpt(props.law, selected.value)
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob(['\uFEFF', text], { type: 'text/plain;charset=utf-8' }))
  a.download = (props.law.title.slice(0, 48) + '-' + (props.law.publishDate || '日期未标注') + '-条文摘录.txt')
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_')
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 30000)
}
</script>

<style scoped>
.excerpt, .chosen { display:flex; flex-wrap:wrap; gap:6px 12px; align-items:center; }
.excerpt { border-radius:8px; background:#eef7f5; padding:8px 12px; margin-bottom:10px; color:#355850; font-size:13px; }
.excerpt button { border:0; background:none; color:var(--green); cursor:pointer; padding:5px 0; font:inherit; font-weight:600; }
.excerpt button:disabled { color:#687873; cursor:default; }
.excerpt button:hover:not(:disabled) { text-decoration:underline; }
.chosen, small { width:100%; }
.chosen { max-height:110px; overflow:auto; }
.chosen button { padding:5px 9px; border-radius:6px; background:white; }
small { font-size:12px; }
</style>
