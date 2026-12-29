<template>
  <details ref="root" class="ip" :open="expanded" @toggle="expanded = $event.target.open">
    <summary>知识产权专题 · 260 条案件目录与 50 条年度报告摘要</summary>
    <section v-if="expanded">
      <p>最高人民法院公开资料 · 专题快照，未计入站内案例总数。年份按发布批次显示。</p>
      <p v-if="group && validGroup" class="batch-bar" role="status">
        <strong>{{ batchName }}</strong> 已按官方发布批次筛选
        <button type="button" @click="clearBatch">显示全部批次</button>
      </p>
      <p v-else-if="selectedUrl && !validUrl(selectedUrl)" role="alert">
        未找到指定批次，当前显示全部批次。 <button type="button" @click="clearBatch">清除批次</button>
      </p>
      <div class="filters">
        <input type="search" aria-label="专题关键词" v-model="query" placeholder="案名、案号、关键词，空格分隔" maxlength="120">
        <select v-model="group" aria-label="发布批次" @change="emit('select-topic', group)">
          <option value="">全部批次</option>
          <option v-for="g in groups" :key="g.url" :value="g.url">{{ g.date.slice(0,4) }} · {{ g.entries.length }} 条</option>
        </select>
      </div>
      <p role="status">匹配 {{ results.length }} 条</p>
      <article v-for="r in results.slice(0,limit)" :key="r.url+r.number">
        <a :href="r.url" target="_blank" rel="noopener noreferrer">{{ r.title }} · 第 {{ r.number }} 项 ↗</a>
        <div v-html="highlight(r.text, words)"></div>
      </article>
      <button v-if="results.length > limit" @click="limit += 10">加载更多</button>
    </section>
  </details>
</template>
<script setup>
import { computed, ref, watch, nextTick } from 'vue'
import { highlight } from '@/utils/highlight'
import groups from './ip.json'
const props = defineProps({ selectedUrl: String })
const emit = defineEmits(['clear-topic', 'select-topic'])
const root = ref(null)
const validUrl = url => Boolean(url && groups.some(g => g.url === url))
const expanded = ref(Boolean(props.selectedUrl))
const query = ref('')
const group = ref(validUrl(props.selectedUrl) ? props.selectedUrl : '')
const validGroup = computed(() => validUrl(group.value))
const batchName = computed(() => groups.find(g => g.url === group.value)?.title)
const limit = ref(10)
function clearBatch() {
  group.value = ''
  emit('clear-topic')
}
watch(() => props.selectedUrl, async (val) => {
  if (val !== group.value) query.value = ''
  group.value = validUrl(val) ? val : ''
  if (!val) return
  expanded.value = true
  await nextTick()
  if (val === props.selectedUrl) root.value?.scrollIntoView({ block: 'start' })
}, { immediate: true })
watch([query, group], () => { limit.value = 10 })
const normalize = s => s.normalize('NFKC').replace(/[\s()〔〕【】]/g, '').toLowerCase()
const words = computed(() => query.value.trim().split(/\s+/).filter(Boolean))
const entries = groups.flatMap(({ entries, ...meta }) => entries.map((text, i) =>
  ({ ...meta, number: i+1, text, search: normalize(meta.title + ' ' + text) })))
const results = computed(() => {
  const terms = words.value.map(normalize)
  return entries.filter(r => (!group.value || group.value === r.url) && terms.every(t => r.search.includes(t)))
})
</script>
<style scoped>
.ip { scroll-margin-top:84px; margin:12px 0; border:1px solid #c4ded9; border-radius:10px; padding:12px 16px; line-height:1.7; overflow-wrap:anywhere }
summary,a { color:var(--green,#00695c); cursor:pointer }
summary { font-weight:600 }
.filters { display:flex; gap:8px; flex-wrap:wrap }
input,select,button { max-width:100%; border:1px solid #adcac4; padding:10px; background:var(--paper,white); color:inherit; border-radius:6px }
input { flex:1 1 220px; min-width:0 }
article { white-space:pre-wrap; padding:10px 0; border-top:1px solid #c4ded9 }
p,a { font-size:13px }
button { width:100%; cursor:pointer }
.batch-bar { display:flex; align-items:center; flex-wrap:wrap; gap:10px; background:#eef7f5; border-radius:7px; padding:8px 12px; color:#0f5a4f }
.batch-bar button { width:auto; padding:4px 10px }
</style>
