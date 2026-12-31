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
    <article v-for="item in comparison.checks" :key="item.label">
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
      <button class="primary" :disabled="s.review.includes(note(item))" @click="append(item)">
        {{ s.review.includes(note(item)) ? '已记入意见' : '记入审查意见' }}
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
      v-model="s.review"
      placeholder="记录审查意见、修订理由及需进一步确认的条款"
      aria-label="合同意见"
    ></textarea>
    <router-link to="/due-diligence" target="_blank">查看企业尽职调查 ↗</router-link>
  </section>
</template>
<script setup>
import { ref, computed, watch } from 'vue'
import { compareFields, reviewBasis } from './fieldReview.js'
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
function note(item) {
  return '【待核对】' + item.label + ' · ' + item.reason + '\n' + reviewBasis(item.rows)
}
function append(item) {
  s.review = [s.review,note(item)].filter(Boolean).join('\n\n')
  recorded.value = item.label + '已写入下方合同意见，导出合同检查时将一并收录。'
}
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
.paired { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:12px; margin:12px 0 }
.paired > div { padding:12px; background:#f2f7f5; border-radius:10px }
.paired small { display:block; color:#47615a; margin-bottom:8px }
.paired b { color:#07594f; font-size:18px }
@media(max-width:640px){ .paired { grid-template-columns:1fr } }
</style>
