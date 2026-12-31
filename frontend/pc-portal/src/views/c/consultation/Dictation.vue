<template>
  <div class="dictation">
    <p>语音由系统识别，可能联网处理。请避免说出敏感信息，核对文字后再提交。</p>
    <el-button :disabled="starting" @click="active ? stop() : start()">{{ active ? '停止录音' : '语音输入' }}</el-button>
    <span role="status">{{ message }}</span>
  </div>
</template>

<script setup>
import { onBeforeUnmount, ref } from 'vue'
import { SpeechRecognition as speech } from '@capacitor-community/speech-recognition'

const question = defineModel({ type: String, required: true })
const active = ref(false), starting = ref(false), message = ref('')
let timer, disposed = false, sequence = 0
async function stop() {
  try { await speech.stop() } catch { message.value = '无法停止，请检查系统录音状态' }
}
async function start() {
  if (starting.value || active.value) return
  const id = ++sequence
  starting.value = true
  try {
    if (!(await speech.available()).available) throw Error()
    if (disposed || (await speech.requestPermissions()).speechRecognition !== 'granted') {
      message.value = '请允许麦克风和语音识别权限'
      return
    }
    if (disposed) return
    starting.value = false
    active.value = true
    message.value = '正在听，请说普通话'
    timer = setTimeout(stop, 30000)
    const { matches } = await speech.start({language:'zh-CN', popup:false, partialResults:false, maxResults:1})
    if (disposed || id !== sequence) return
    const text = matches?.[0]?.trim()
    if (!text) throw Error()
    const combined = question.value + text
    question.value = Array.from(combined).slice(0,1000).join('')
    message.value = combined === question.value ? '已填入，请核对' : '超出字数限制，已截断，请核对'
  } catch { message.value = '语音识别未完成，可以重试或使用键盘输入' }
  finally {
    clearTimeout(timer)
    starting.value = active.value = false
  }
}
onBeforeUnmount(() => {
  disposed = true
  clearTimeout(timer)
  if (active.value) stop()
})
</script>
<style scoped>
.dictation { margin-top: 12px; color: #516962; font-size: 14px; line-height: 1.6 }
.dictation p { margin-bottom: 8px }
.dictation span { margin-left: 8px }
</style>
