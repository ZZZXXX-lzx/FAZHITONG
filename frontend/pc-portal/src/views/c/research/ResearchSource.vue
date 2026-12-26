<template>
  <el-dialog v-model="visible" title="查看研究资料" append-to-body width="min(740px, 94vw)" top="6vh"
    :show-close="!busy" :close-on-press-escape="!busy" :close-on-click-modal="!busy" @closed="reset">
    <el-skeleton v-if="loading" animated :rows="6" />
    <p v-else-if="error">资料不可用或加载失败。<el-button link type="primary" @click="open(item)">重新读取</el-button></p>
    <div v-else-if="source" class="reading">
      <div class="meta"><el-tag size="small">{{ sourceTypes[item.kind] }}</el-tag>
        <span>{{ source.origin }}</span><span>{{ sourceLabel(item.kind, source) }}</span>
      </div>
      <h2>{{ source.title }}</h2>
      <el-alert v-if="source.state === 'CHANGED'" type="warning" :closable="false"
        title="库内资料有变化，请核对当前内容。确认已读仅更新这个账号的记录。" />
      <p v-if="source.title !== item.savedTitle" class="fzt-sub">保存时的标题　{{ item.savedTitle }}</p>
      <div v-if="item.kind !== 'CASE'" class="source-info">
        <p>发布 {{ source.publishDate || '未标注' }}　施行 {{ source.effectiveDate || '未标注' }}</p>
        <a v-if="url" :href="url.href" rel="noopener noreferrer" target="_blank">查看录入来源（{{ url.host }}）↗</a>
        <span v-else>未录入有效来源链接</span>
        <p>来源与效力状态均为库内记录，使用前请核对原文及适用版本。</p>
      </div>
      <p v-else-if="source.provider === 'SEED_REF'" class="source-info">本条为模拟案例，仅用于演示检索。</p>
      <div v-if="item.note" class="annotation"><strong>我的批注</strong><p>{{ item.note }}</p></div>
      <h3>{{ item.kind === 'ARTICLE' ? '条文内容' : '库内摘要' }}</h3>
      <p>{{ source.content || '暂未录入' }}</p>
      <template v-for="[key, title] in fields" :key="key">
        <div v-if="source[key]"><h3>{{ title }}</h3><p>{{ source[key] }}</p></div>
      </template>
      <details v-if="source.fullText"><summary>查看收录原文</summary><p>{{ source.fullText }}</p></details>
      <el-input v-if="manual" type="textarea" readonly aria-label="手动复制来源" :rows="5" :model-value="manual" />
    </div>
    <template #footer>
      <div class="fzt-actions controls">
        <el-button v-if="source" :disabled="busy" @click="copy">复制来源信息</el-button>
        <el-button v-if="source?.state === 'CHANGED'" type="primary" :disabled="stale" :loading="busy" @click="acknowledge">确认已读</el-button>
        <el-button :disabled="busy" @click="visible = false">关闭</el-button>
      </div>
    </template>
  </el-dialog>
</template>

<script setup>
import { computed, onBeforeUnmount, ref } from 'vue'
import { ElMessage } from 'element-plus'
import { researchApi } from '@/api'
import { regulationSource } from '@/utils/regulation'
import { sourceLabel, sourceText, sourceTypes } from '@/utils/research'

const emit = defineEmits(['changed'])
const fields = [['focusPoints', '争议焦点'], ['judgmentBasis', '判决依据'], ['judgmentResult', '判决结果']]
const item = ref(null), source = ref(null), manual = ref('')
const visible = ref(false), loading = ref(false), error = ref(false), stale = ref(false), busy = ref(false)
const url = computed(() => regulationSource(source.value?.sourceUrl))
let epoch = 0

function reset() {
  epoch++
  source.value = item.value = null
  manual.value = ''
  error.value = loading.value = stale.value = busy.value = false
}
async function open(row) {
  reset()
  const request = epoch
  item.value = row
  visible.value = loading.value = true
  try {
    const data = await researchApi.source(row.id)
    if (request === epoch) source.value = data
  } catch {
    if (request === epoch) { error.value = true; emit('changed') }
  } finally { if (request === epoch) loading.value = false }
}
async function acknowledge() {
  if (busy.value || stale.value) return
  const request = epoch
  busy.value = true
  try {
    await researchApi.acknowledge(item.value, source.value.stamp)
    if (request === epoch) { visible.value = false; emit('changed'); ElMessage.success('当前版本已读') }
  } catch (e) {
    if (request === epoch && e.response?.status === 409) { stale.value = true; emit('changed') }
  } finally { if (request === epoch) busy.value = false }
}
async function copy() {
  const request = epoch, text = sourceText(item.value, source.value)
  try {
    await navigator.clipboard.writeText(text)
    if (request === epoch) ElMessage.success('已复制来源信息，不含个人批注')
  } catch { if (request === epoch) { manual.value = text; ElMessage.info('请从下方文本框手动复制') } }
}
onBeforeUnmount(reset)
defineExpose({ open })
</script>

<style scoped>
.reading { overflow-wrap: anywhere; line-height: 1.8; max-height: 64vh; padding: 0 8px 6px 0; overflow-y: auto; }
h2 { font-size: 21px; margin: 10px 0; line-height: 1.5; }
h3 { margin: 15px 0 5px; font-size: 16px; }
.meta { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 12px; font-size: 13px; color: var(--muted); }
.source-info { font-size: 13px; margin: 10px 0; color: var(--muted); }
.annotation { margin: 15px 0; border-radius: 8px; background: #f2f7f5; padding: 12px 15px; color: var(--deep); }
p { white-space: pre-wrap; }
details { margin: 14px 0; }
summary { color: var(--green); cursor: pointer; }
.controls { justify-content: flex-end; }
</style>
