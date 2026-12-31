<template>
  <section>
    <h2>合同版本对比</h2>
    <p>可从卷宗选取文件或在这里录入，最多 6 份。对比结果以所选两版的文字为准。</p>
    <button
      @click="s.contracts.push({ name: '版本 ' + (s.contracts.length + 1), text: '' })"
      :disabled="s.contracts.length >= 6"
    >
      新增版本
    </button>
    <details v-for="(c, i) in s.contracts" :key="i" :open="i < 2">
      <summary>{{ c.name }}</summary>
      <div class="row">
        <input v-model="c.name" aria-label="版本名" /><button @click="remove(i)">移除版本</button>
      </div>
      <textarea :ref="el => editors[i] = el" v-model="c.text" :aria-label="'合同正文' + (i + 1)" placeholder="粘贴合同正文"></textarea>
    </details>
    <div v-if="s.contracts.length" class="row">
      <label
        >基准版<select v-model="left">
          <option v-for="(c, i) in s.contracts" :value="i" :key="i">{{ c.name }}</option>
        </select></label
      >
      <label
        >审阅版<select v-model="right">
          <option v-for="(c, i) in s.contracts" :value="i" :key="i">{{ c.name }}</option>
        </select></label
      >
      <button :disabled="!a || !b || left === right" @click="compare">比较修订</button>
    </div>
    <p role="status">{{ status }}</p>
    <pre
      v-if="diff.length"
      class="results"
    ><span v-for="(p,i) in diff" :key="i" :class="{add:p.added,del:p.removed}">{{p.value}}</span></pre>
  </section>
  <section v-if="a && b && left !== right" class="field-review">
    <h2>关键条款核对 · {{ comparison.checks.length }} 项</h2>
    <p>按明确标注的金额、日期、期限和比例查找差异。仅一版识别到时，请核实另一版是否改用其他写法。</p>
    <p v-if="comparison.truncated" role="alert">每版最多核对 200 条，请拆分长合同。</p>
    <p v-if="!comparison.checks.length">未发现可列出的字段差异，请继续对照原文。</p>
    <div v-if="list.items.length" class="check-tools">
      <p>已记入 {{ list.items.length - pending.length }} 项，未记入 {{ pending.length }} 项。记入意见后仍需人工核实。</p>
      <div class="row">
        <label><input v-model="pendingOnly" type="checkbox" /> 只看未记入</label>
        <button :disabled="!pending.length" @click="append(pending)">记入全部未记入项</button>
        <button :disabled="!visible.length" @click="download">导出当前清单 CSV</button>
      </div>
      <small>清单包含版本名和原文片段，请妥善保管。每项意见最多摘录 12 条，清单列出全部已识别差异值。</small>
      <p v-if="!visible.length">当前差异均已记入，取消筛选可查看全部。</p>
    </div>
    <div v-if="list.previous.length" class="previous">
      <p role="status">有 {{ list.previous.length }} 条旧意见与当前对比不一致，可能来自其他版本或已手动修改。请核实后再使用。</p>
      <button v-for="(hit,i) in list.previous" :key="hit.start" @click="locateOpinion(hit)">查看旧意见 {{ i+1 }} · {{ hit.label }}</button>
    </div>
    <article v-for="item in visible" :key="item.label">
      <h3>{{ item.label }} · {{ item.reason }}</h3>
      <div class="paired">
        <div v-for="(title, side) in ['基准版','审阅版']" :key="title">
          <small>{{ title }} · {{ s.contracts[side ? right : left]?.name }}</small>
          <p v-if="!item.rows.some(r => r.index === side)">未定位到明确值</p>
          <div v-for="row in item.rows.filter(r => r.index === side)" :key="row.start">
            <b>{{ row.value }}</b>
            <p>{{ row.quote }}</p>
            <button @click="locate(row)">定位{{ title }}原文</button>
          </div>
        </div>
      </div>
      <button class="primary" :disabled="item.recorded" @click="append([item])">
        {{ item.recorded ? '已记入意见' : '记入审查意见' }}
      </button>
    </article>
    <p role="status">{{ recorded }}</p>
  </section>
  <section v-if="b">
    <h2>审阅版条款检查</h2>
    <p>按关键词提取首个命中片段，需逐条核对。未找到关键词不代表缺失条款。</p>
    <article v-for="x in clauses(b)" :key="x.label">
      <b>{{ x.label }}</b
      >　{{ x.excerpt || '未定位，待核对' }}
    </article>
    <h3>金额与日期线索</h3>
    <p>
      {{
        [...new Set(b.match(/(?:[0-9,，]+(?:[.][0-9]+)?万?元|\d{4}[年./-]\d{1,2}[月./-]\d{1,2}日?)/g))]
          .slice(0, 60)
          .join(' · ') || '未识别'
      }}
    </p>
    <textarea
      ref="opinion"
      v-model="s.review"
      placeholder="记录审查意见、修订理由及需进一步确认的条款"
      aria-label="合同意见"
    ></textarea>
    <router-link to="/due-diligence" target="_blank">查看企业尽职调查 ↗</router-link>
  </section>
</template>
<script setup>
import { ref, computed, watch } from 'vue'
import { save } from './files'
import { reviewList, reviewCsv } from './reviewList.js'
import { compareFields } from './fieldReview.js'
import { clauses } from './core'
const { s } = defineProps({ s: Object })
const left = ref(0),
  right = ref(1),
  diff = ref([]),
  status = ref('')
const a = computed(() => s.contracts[left.value]?.text),
  b = computed(() => s.contracts[right.value]?.text)
const editors = []
const recorded = ref('')
const comparison = computed(() => compareFields([left.value,right.value].map((i,side) => ({
  name:(side ? '审阅版 ' : '基准版 ') + s.contracts[i]?.name, text:s.contracts[i]?.text || '',
})),true))
function locate(row) {
  const el = editors[row.index ? right.value : left.value]
  el.closest('details').open = true
  el.focus()
  el.setSelectionRange(row.start,row.end)
  el.scrollIntoView({block:'center'})
}
const opinion = ref(null)
const pendingOnly = ref(false)
const list = computed(() => reviewList(comparison.value.checks, s.review))
const pending = computed(() => list.value.items.filter(item => !item.recorded))
const visible = computed(() => pendingOnly.value ? pending.value : list.value.items)
function locateOpinion(hit) {
  opinion.value.focus()
  opinion.value.setSelectionRange(hit.start,hit.end)
  opinion.value.scrollIntoView({block:'center'})
}
function append(items) {
  s.review = [s.review,...items.map(item => item.note)].filter(Boolean).join('\n\n')
  recorded.value = '已写入 ' + items.length + ' 项，导出合同检查时将一并收录。'
}
function download() {
  save(new Blob([reviewCsv(visible.value,comparison.value.truncated)], {type:'text/csv;charset=utf-8'}), '合同条款核对.csv')
}
watch([left,right], () => { pendingOnly.value = false })
watch(
  () => s.contracts.length,
  (n) => {
    if (n && (right.value < 0 || right.value >= n)) right.value = n - 1
    if (n === 2) right.value = 1
  },
  { immediate:true },
)
watch([a, b, left, right], () => {
  recorded.value = ''
  diff.value = []
  status.value = ''
})
function remove(i) {
  if (confirm('移除此版本？')) {
    s.contracts.splice(i, 1)
    left.value = 0
    right.value = Math.min(1, s.contracts.length - 1)
  }
}
async function compare() {
  const { diffChars } = await import('diff')
  const parts = diffChars(a.value, b.value, { timeout: 500, maxEditLength: 5000 })
  diff.value = parts || []
  status.value = !parts
    ? '差异过多，请分段对比'
    : parts.some((p) => p.added || p.removed)
      ? '绿色为新增，红色删除线为移除'
      : '两版文字一致'
}
</script>
<style scoped>
.check-tools,.previous { padding:14px; background:#edf6f3; border-radius:10px; margin:12px 0; overflow-wrap:anywhere }
.check-tools input { width:auto; min-width:0 }
.check-tools small { display:block; margin-top:10px }
.previous { background:#fff5de }
.previous button { margin:4px; max-width:100%; white-space:normal }
.paired > div { overflow-wrap:anywhere }
.paired { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:12px; margin:12px 0 }
.paired > div { padding:12px; background:#f2f7f5; border-radius:10px }
.paired small { display:block; color:#47615a; margin-bottom:8px }
.paired b { color:#07594f; font-size:18px }
@media(max-width:640px){ .paired { grid-template-columns:1fr } }
</style>
