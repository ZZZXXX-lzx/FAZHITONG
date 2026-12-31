<template>
  <div class="reader" ref="root">
    <div class="row">
      <small>共 {{ lines.length }} 段 · 按非空行编号</small>
      <label>跳至第 <input v-model="jump" type="number" min="1" :max="lines.length" @keydown.enter.prevent="go(jump)"> 段</label>
      <button @click="go(jump)">定位</button>
    </div>
    <p v-if="error" role="alert">{{ error }}</p>
    <div class="pages">
      <div v-for="(line, i) in lines.slice(start, start + size)" :key="start+i" :data-line="start+i+1"
        tabindex="-1" :class="{ target: current === start+i+1 }">
        <div class="row">
          <strong>第{{ start+i+1 }}段</strong>
          <button v-if="review" :disabled="busy" @click="$emit('annotate', start+i+1)">批注此段</button>
        </div>
        <pre>{{ line }}</pre>
      </div>
    </div>
    <div class="row">
      <button v-if="start" @click="go(start-size+1)">上一组</button>
      <button v-if="start+size < lines.length" @click="go(start+size+1)">下一组</button>
      <button v-if="origin" @click="origin.focus()">返回复核意见</button>
    </div>
  </div>
</template>
<script setup>
import { computed, ref, nextTick, onMounted } from 'vue'
import { paragraphs } from './paragraphs'
const props = defineProps({ body: String, review: Boolean, busy: Boolean, focusLine: Number, origin: Object })
defineEmits(['annotate'])
const size = 20
const lines = computed(() => paragraphs(props.body))
const root = ref()
const start = ref(0), current = ref(0), jump = ref(1), error = ref('')
async function go(value) {
  error.value = ''
  const n = Number(value)
  if (!Number.isInteger(n) || n < 1 || n > lines.value.length) {
    error.value = '未找到该段，请核对段号'
    root.value.scrollIntoView({ block: 'center' })
    return
  }
  current.value = jump.value = n
  start.value = Math.floor((n-1)/size)*size
  await nextTick()
  const target = root.value?.querySelector('[data-line="' + n + '"]')
  target?.focus({ preventScroll: true })
  target?.scrollIntoView({ block: target.offsetHeight > window.innerHeight * 0.45 ? 'start' : 'center' })
}
onMounted(() => { if (props.focusLine) go(props.focusLine) })
</script>
<style scoped>
.reader { min-width:0; padding:10px; background:#f4f8f7; border-radius:10px; }
.reader input { width:76px; display:inline-block; }
.pages { overflow:auto; max-height:50vh; margin:8px 0; }
.pages > div { scroll-margin-top:72px; background:white; padding:10px; border-left:3px solid #d8e9e4; margin-bottom:6px; }
.pages .target { border-color:#00745f; background:#fff6d9; }
pre { white-space:pre-wrap; overflow-wrap:anywhere; font:inherit; margin:6px 0; }
</style>
