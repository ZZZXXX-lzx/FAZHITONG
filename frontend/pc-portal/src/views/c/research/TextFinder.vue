<template>
  <section>
    <div class="find">
      <el-input v-model="query" maxlength="100" clearable placeholder="查找原文，多词用空格分隔" aria-label="在原文中查找"
        @keydown.enter.prevent="!$event.isComposing && move($event.shiftKey ? -1 : 1)" />
      <small aria-live="polite">{{ count ? (index + 1) + ' / ' + count : query.trim() ? '未找到' : '' }}</small>
      <el-button size="small" :disabled="!count" @click="move(-1)">上一处</el-button>
      <el-button size="small" :disabled="!count" @click="move(1)">下一处</el-button>
    </div>
    <div class="reading" ref="reading" tabindex="0" v-html="html"></div>
  </section>
</template>
<script setup>
import { computed, ref, watch } from 'vue'
import { highlight } from '@/utils/highlight'
const props = defineProps({ text: String })
const reading = ref(null)
const query = ref('')
const index = ref(0)
const count = ref(0)
const html = computed(() => highlight(props.text, query.value.trim().split(/\s+/)))
let hits = []
function move(step) {
  if (!hits.length) return
  hits[index.value].classList.remove('current')
  index.value = (index.value + step + hits.length) % hits.length
  const hit = hits[index.value]
  hit.classList.add('current')
  const box = reading.value
  box.scrollTop += hit.getBoundingClientRect().top - box.getBoundingClientRect().top - box.clientHeight / 3
}
watch(html, () => {
  hits = reading.value.querySelectorAll('mark')
  count.value = hits.length
  index.value = 0
  reading.value.scrollTop = 0
  move(0)
}, { flush: 'post' })
</script>
<style scoped>
.find { display:flex; align-items:center; flex-wrap:wrap; gap:8px; margin:12px 0 }
.find .el-input { flex:1 1 160px }
.find .el-button { margin:0 }
.reading { white-space:pre-wrap; overflow-wrap:anywhere; line-height:1.9; max-height:52vh; overflow:auto }
.reading :deep(mark.current) { background:#00695c; color:white }
</style>
