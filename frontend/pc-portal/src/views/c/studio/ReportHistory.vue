<template>
  <section>
    <h2>报告版本对比</h2>
    <p>
      保存当前分析正文及办理状态，最多 12
      版。历史内容可能含未遮盖的个人信息，仅保留在本页，离开前请下载加密档案。
    </p>
    <div class="row">
      <input
        maxlength="60"
        aria-label="版本说明"
        placeholder="版本说明，例如第二轮补证后"
        v-model="label"
      /><button class="primary" :disabled="versions.length >= 12 || !ready" @click="capture">
        保存当前版本
      </button>
    </div>
    <p role="status">{{ notice }}</p>
    <template v-if="versions.length">
      <div class="row">
        <label
          >对比基准<select v-model.number="left">
            <option v-for="(v, i) in versions" :key="i" :value="i">
              {{ i + 1 }} · {{ v.name }} · {{ v.at }}
            </option>
          </select></label
        >
        <label
          >对比目标<select v-model.number="right">
            <option :value="-1">当前工作稿</option>
            <option v-for="(v, i) in versions" :key="i" :value="i">
              {{ i + 1 }} · {{ v.name }} · {{ v.at }}
            </option>
          </select></label
        >
        <button class="primary" :disabled="!parts || !changes.length || busy" @click="download">
          导出差异 Word
        </button>
        <button @click="remove">删除基准版本</button>
      </div>
      <p>差异文件仅列出变动行，遮盖常见号码和邮箱，未加密。</p>
      <details>
        <summary>查看基准全文</summary>
        <pre>{{ versions[left]?.body }}</pre>
      </details>
      <label><input type="checkbox" v-model="only" /> 只看变化</label>
      <p v-if="!parts">差异较大，无法逐行比较，请核对两版全文。</p>
      <p v-else-if="!changes.length">两版正文相同</p>
      <p v-else>新增 {{ amount(true) }} 行，删除 {{ amount(false) }} 行。修改会同时显示旧行和新行。</p>
      <div class="diff" v-if="parts">
        <pre
          v-for="(part, i) in only ? changes : parts"
          :key="i"
          :class="{ plus: part.added, minus: part.removed }"
          >{{ part.added ? '＋ ' : part.removed ? '－ ' : '' }}{{ part.value }}</pre>
      </div>
      <details>
        <summary>查看目标全文</summary>
        <pre>{{ target }}</pre>
      </details>
    </template>
  </section>
</template>
<script setup>
import { computed, ref } from 'vue'
import { diffLines } from 'diff'
import { redact } from './core'
import { differenceText } from './progress'
import { analysisText } from './analysis'
const { s, a, ready } = defineProps({ s: Object, a: Object, ready: Boolean })
const left = ref(0),
  right = ref(-1),
  label = ref(''),
  notice = ref(''),
  only = ref(true)
const versions = computed(() => s.versions || [])
const body = computed(() => [s.name || '办案分析报告', analysisText(s, a)].join('\n'))
const target = computed(() => (right.value === -1 ? body.value : versions.value[right.value]?.body || ''))
const parts = computed(() =>
  diffLines(versions.value[left.value]?.body || '', target.value, { timeout: 250, maxEditLength: 3000 }),
)
const changes = computed(() => (parts.value || []).filter((x) => x.added || x.removed))
const amount = (added) =>
  changes.value.filter((x) => (added ? x.added : x.removed)).reduce((n, x) => n + x.count, 0)
const busy = ref(false)
async function download() {
  busy.value = true
  try {
    const labelOf = (i) =>
      i < 0 ? '当前工作稿' : i + 1 + ' · ' + versions.value[i].name + ' · ' + versions.value[i].at
    const body = differenceText(labelOf(left.value), labelOf(right.value), parts.value)
    const { word } = await import('./files')
    await word(redact('办案报告版本差异\n' + body), '办案报告版本差异')
    notice.value = '已生成差异文件，请复核后使用。'
  } catch {
    notice.value = '导出失败，请重试。'
  } finally {
    busy.value = false
  }
}
function capture() {
  const text = body.value
  if (new TextEncoder().encode(JSON.stringify([...versions.value, text])).length > 10000000) {
    notice.value = '版本总量超过 10 MB，请先备份并清理旧版。'
    return
  }
  const at = new Date().toLocaleString()
  s.versions ??= []
  s.versions.push({ name: label.value.trim() || '办案工作稿', at, body: text })
  left.value = s.versions.length - 1
  right.value = -1
  label.value = ''
  notice.value = '已保存到本页，修改工作稿后可查看差异。'
}
function remove() {
  if (!confirm('从本页删除选定的基准版本？')) return
  s.versions.splice(left.value, 1)
  left.value = 0
  right.value = -1
  notice.value = '已删除基准版本。'
}
</script>
<style scoped>
.diff,
details pre {
  max-height: 460px;
  overflow: auto;
}
.diff pre {
  padding: 8px;
  margin: 0;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
.plus {
  background: #def4e8;
  color: #145538;
}
.minus {
  background: #fff0e9;
  color: #923c1a;
}
</style>
