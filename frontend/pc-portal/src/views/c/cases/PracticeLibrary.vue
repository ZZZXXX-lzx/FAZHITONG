<template>
  <details class="practice" :open="standalone" @toggle="load($event.target.open)">
    <summary>法院实务专题 · 199 篇</summary>
    <p>最高人民法院公开选编，按发布年份浏览。实务材料单独收录，不计入裁判案例。</p>
    <button v-if="failed" @click="load(true)">载入失败，重新加载</button>
    <p v-else-if="!rows.length">正在加载专题…</p>
    <template v-else>
      <div class="tools">
        <input type="search" v-model="query" maxlength="100" aria-label="实务全文检索" placeholder="机构、标题、正文，多个词用空格分隔">
        <select v-model="year" aria-label="发布年份">
          <option value="">全部年份</option>
          <option v-for="y in years" :key="y">{{ y }}</option>
        </select>
        <button @click="query = year = category = ''">重置</button>
      </div>
      <div class="tools">
        <button v-for="k in categories" :key="k" :aria-pressed="category === k" @click="category=k">
          {{ k || '全部' }} {{ matches.filter(r => !k || r.kind === k).length }}
        </button>
      </div>
      <p v-if="!results.length" role="status">未找到匹配资料，请减少关键词或调整年份。</p>
      <article v-for="r in results.slice(0,limit)" :key="r.name">
        <small>{{ r.kind }} · {{ r.date }}　{{ r.org }}</small>
        <button class="heading" :aria-expanded="active===r.name" @click="active=active===r.name?'':r.name">
          <span v-html="highlight(r.name,words)"></span>
          <small>{{ active===r.name?'收起':'阅读全文' }}</small>
        </button>
        <div v-if="active===r.name" class="full" tabindex="0" v-html="highlight(r.body,words)"></div>
        <div v-else v-html="highlight(snippet(r.body),words)"></div>
        <a v-if="active===r.name" :href="r.url" target="_blank" rel="noopener noreferrer">{{ r.source }} {{ r.ref }} ↗</a>
      </article>
      <button v-if="limit<results.length" @click="limit+=10">继续加载（剩余 {{ results.length-limit }} 篇）</button>
    </template>
  </details>
</template>
<script setup>
import { ref, computed, watch, onMounted } from 'vue'
import { highlight } from '@/utils/highlight'
const props = defineProps({standalone:Boolean})
const rows=ref([]), failed=ref(false), query=ref(''), category=ref(''), year=ref(''), active=ref(''), limit=ref(10)
const categories=['','法庭建设','基层治理','司法改革']
async function load(open) {
  if (!open || rows.value.length) return
  failed.value=false
  try {
    const data=(await import('./practice.json')).default
    rows.value=data.map(r=>({...r,index:[r.name,r.org,r.body,r.ref,r.source].join(' ').toLowerCase()}))
  } catch { failed.value=true }
}
onMounted(()=>load(props.standalone))
const years=computed(()=>[...new Set(rows.value.map(r=>r.date.slice(0,4)))].sort().reverse())
const words=computed(()=>query.value.toLowerCase().split(/\s+/).filter(Boolean))
const matches=computed(()=>rows.value.filter(r=>r.date.startsWith(year.value)&&words.value.every(w=>r.index.includes(w))))
const results=computed(()=>matches.value.filter(r=>!category.value||r.kind===category.value))
watch([year,query,category],()=>{limit.value=10;active.value=''})
function snippet(body) {
  const hits=words.value.map(w=>body.toLowerCase().indexOf(w)).filter(i=>i>=0)
  const start=hits.length?Math.max(0,Math.min(...hits)-28):0
  return (start?'…':'')+body.slice(start,start+105)+(body.length>start+105?'…':'')
}
</script>
<style scoped>
.practice{border:1px solid #bfd6d2;border-radius:10px;padding:14px;margin:12px 0;line-height:1.75;overflow-wrap:anywhere}
summary,.heading,a{color:#00695c;cursor:pointer;font-weight:600}
.tools{display:flex;flex-wrap:wrap;gap:8px;margin:12px 0}
button,select,input{font:inherit;color:inherit;padding:5px 10px;background:transparent;border:1px solid #aecac3;border-radius:7px}
button{cursor:pointer}
button[aria-pressed=true]{background:#00695c;color:white}
input{flex:1 1 230px;min-width:0}
article{border-top:1px solid #d8e5e1;padding:15px 0}
small,p,a{font-size:13px}
.heading{display:flex;align-items:center;justify-content:space-between;width:100%;gap:12px;text-align:left;font-size:17px;padding:6px 0;border:0;font-weight:600;color:#00695c}
.heading small{flex:none}
.full{white-space:pre-wrap;max-height:55vh;overflow:auto;padding:10px 0;line-height:2}
</style>
