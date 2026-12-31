<template>
  <section>
    <h2>卷宗与证据目录</h2>
    <p>
      文件只在本机提取文字。扫描 PDF 和图片使用中文
      OCR。识别可能误读数字，请对照原件逐页核对日期、金额和证件号码。页码按输入顺序累计，Word
      和文本页数需手动校正。
    </p>
    <div class="row">
      <label class="pick"
        >{{ reading ? '正在读取…' : '导入材料'
        }}<input
          hidden
          type="file"
          multiple
          :disabled="reading"
          accept=".docx,.pdf,.txt,.csv,.md,.png,.webp,.jpg,.jpeg"
          @change="read"
      /></label>
      <label class="pick camera">拍照识别<input hidden type="file" capture="environment"
        accept="image/jpeg,image/png,image/webp" :disabled="reading" @change="read" /></label>
      <label class="pick">图片归档<input hidden type="file" accept="image/jpeg,image/png,image/webp"
        multiple :disabled="reading" @change="read($event,true)" /></label>
      <label class="pick camera">拍照归档<input hidden type="file" accept="image/jpeg,image/png,image/webp"
        capture="environment" :disabled="reading" @change="read($event,true)" /></label>
      <button v-if="reading" type="button" @click="stopImport">停止导入</button>
      <button
        @click="
          s.files.push({
            name: '记录 ' + (s.files.length + 1),
            text: '',
            purpose: '',
            origin: '',
            pages: 1,
            verified: false,
          })
        "
      >
        新增文字记录
      </button>
      <button @click="$emit('report')">导出目录</button>
    </div>
    <p>图片归档会把压缩图随加密档案保存，无需联网识别。请另存原件，上传档案前核对图片中的个人信息。</p>
    <p role="status">{{ message }}</p>
    <p v-for="(err, index) in errors" :key="index" role="alert">{{ err }}</p>
    <input
      v-if="s.files.length"
      v-model="filter"
      placeholder="在卷宗内搜索姓名、日期或关键词"
      aria-label="卷宗内搜索"
    />
    <template v-for="(f, i) in s.files" :key="i">
      <details
        v-show="!filter || [f.name, f.text, f.purpose, f.origin].join(' ').includes(filter)"
        :open="!f.verified"
      >
        <summary>{{ dir[i] }} · {{ f.verified ? '已核对' : '待核对' }}</summary>
        <div class="row">
          <label>名称<input v-model="f.name" @input="f.verified = false" /></label>
          <label>来源<input v-model="f.origin" @input="f.verified = false" /></label>
          <label
            >页数<input type="number" min="1" max="9999" v-model.number="f.pages" @input="f.verified = false"
          /></label>
        </div>
        <input
          v-model="f.purpose"
          placeholder="证明目的或关联争议点"
          aria-label="证明目的"
          @input="f.verified = false"
        />
        <div v-if="f.preview">
          <img :src="f.preview" alt="卷宗图片压缩预览" />
          <button @click="removePreview(f)">移除预览图</button>
        </div>
        <textarea v-model="f.text" aria-label="材料正文" rows="5" @input="f.verified = false"></textarea>
        <div class="row">
          <label><input type="checkbox" v-model="f.verified" /> 已对照原件</label>
          <button :disabled="i === 0" @click="s.files.splice(i - 1, 0, ...s.files.splice(i, 1))">上移</button>
          <button @click="contract(f)">用于合同对比</button>
          <button @click="remove(i)">移除</button>
        </div>
      </details>
    </template>
  </section>
  <section>
    <h2>案件时间线</h2>
    <p>从正文抽取完整日期和附近原句，供比对时间顺序。每份最多识别 2,000 处。</p>
    <div class="results">
      <article v-for="(e, i) of events" :key="i">
        <strong>{{ e.date }} · 证据 {{ e.id }}</strong
        >　{{ e.quote }}
      </article>
    </div>
    <p v-if="!events.length">暂无完整日期。可录入例如 2026年3月1日 的日期。</p>
  </section>
</template>
<script setup>
import { computed, onBeforeUnmount, ref } from 'vue'
import { photoRecord } from './photo'
import { directory, timeline } from './core'
const { s } = defineProps({ s: Object })
const emit = defineEmits(['report', 'deal'])
const dir = computed(() => directory(s.files)),
  events = computed(() => timeline(s.files))
const filter = ref(''),
  message = ref(''),
  errors = ref([]),
  reading = ref(false)
function contract(f) {
  if (s.contracts.length >= 6) {
    message.value = '最多比较 6 份合同，请先移除旧版本'
    return
  }
  s.contracts.push({ name: f.name, text: f.text })
  emit('deal')
}
function remove(i) {
  if (confirm('从工作台移除这份材料？')) s.files.splice(i, 1)
}
let active
function stopImport() {
  if (!active) return
  active.abort()
  active = null
  reading.value = false
  message.value = '已停止导入。已读完的材料已保留。'
}
onBeforeUnmount(stopImport)

function removePreview(file) {
  if (confirm('仅移除预览图，保留本条材料文字？')) {
    delete file.preview
    file.verified = false
  }
}
async function read(e, photo = false) {
  const files = Array.from(e.target.files)
  e.target.value = ''
  if (!files.length || active) return
  active = new AbortController()
  const { signal } = active
  const report = (text) => {
    if (!signal.aborted) message.value = text
  }
  reading.value = true
  errors.value = []
  filter.value = ''
  let added = 0
  try {
    const readFile = photo ? photoRecord : (await import('./files')).readFile
    for (const file of files) {
      if (signal.aborted) return
      report('正在处理 ' + file.name)
      try {
        const item = await readFile(file, report, signal)
        if (signal.aborted) return
        s.files.push(item)
        added++
      } catch (err) {
        if (signal.aborted) return
        errors.value.push(file.name + ' · ' + (err?.message || '读取失败，请检查文件后重新导入。'))
      }
    }
    report('已导入 ' + added + ' 份')
  } catch {
    report('加载解析器失败，请重新打开页面')
  } finally {
    if (!signal.aborted) {
      active = null
      reading.value = false
    }
  }
}
</script>

<style scoped>
img { display:block; max-width:100%; max-height:70vh; object-fit:contain; margin:10px auto }
@media (hover: hover) and (pointer: fine) { .pick.camera { display: none } }
</style>
