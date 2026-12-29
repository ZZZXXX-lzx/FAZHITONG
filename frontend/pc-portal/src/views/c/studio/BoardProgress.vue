<template>
  <details @toggle="toggle" class="handoff">
    <summary>按人汇总与进度表</summary>
    <p>仅发起人可见，统计全案各页任务。经办包括待接收、办理中和退回补查，提交后仅计入复核。</p>
    <template v-if="figures">
      <div class="recap">
        <b>{{ figures.pending }} 项待处理</b>
        <span
          >逾期 {{ figures.late }} 项，今日到期 {{ figures.today }} 项，未定期限
          {{ figures.undated }} 项。</span
        >
      </div>
      <div class="people" v-if="figures.workloads.length">
        <article v-for="person in figures.workloads" :key="person.id">
          <div class="row">
            <b>{{ person.id === project.ownerId ? '本人' : '账号' }} #{{ person.id }}</b>
            <mark v-if="person.overdue">逾期 {{ person.overdue }}</mark>
          </div>
          <div>待经办 {{ person.handle }}　待复核 {{ person.review }}</div>
          <small>{{ person.earliest ? '最早期限 ' + person.earliest : '尚未设置期限' }}</small>
        </article>
      </div>
      <small
        >截至 {{ data.asOf.replace('T', ' ') }}（北京时间），共 {{ figures.total }} 项，办结率
        {{ figures.percent }}。已办结 {{ figures.done }} 项，已撤回或拒收 {{ figures.closed }} 项。</small
      >
      <label
        ><input type="checkbox" v-model="titles" :disabled="exporting" /> 在表中包含案件名和任务标题</label
      >
      <p>
        Word
        保留账号和任务编号，不含办理说明、意见或材料。文件未加密，勾选名称后仅尝试遮盖常见号码和邮箱，分享前请核对。
      </p>
      <button class="primary" :disabled="exporting || loading" @click="download">
        {{ exporting ? '正在生成…' : '导出案件进度表 Word' }}
      </button>
    </template>
    <p v-else-if="loading" role="status">正在汇总…</p>
    <p v-if="message" role="status">{{ message }}</p>
    <button v-if="!loading && !figures" @click="load">重试汇总</button>
  </details>
</template>
<script setup>
import { ref, computed, onBeforeUnmount, watch } from 'vue'
import request from '@/api/request'
import { caseProgress, messageOf } from './board'
const props = defineProps({ project: Object, tick: Number, active: Boolean })
const data = ref(null),
  expanded = ref(false),
  loading = ref(false),
  exporting = ref(false),
  titles = ref(false),
  message = ref('')
const figures = computed(() => data.value && caseProgress(data.value))
let seq = 0
async function snapshot(include = false) {
  return request.get('/user/board/cases/' + props.project.id + '/progress', {
    params: { titles: include },
    quiet: true,
  })
}
function clear() {
  seq++
  data.value = null
  loading.value = exporting.value = titles.value = false
  message.value = ''
}
function toggle(event) {
  expanded.value = event.target.open
  if (expanded.value) load()
  else clear()
}
async function load() {
  if (!props.active || loading.value || exporting.value || !expanded.value) return
  loading.value = true
  const ticket = ++seq
  try {
    const response = await snapshot()
    if (ticket === seq) {
      if (!data.value) message.value = ''
      data.value = response
    }
  } catch (e) {
    if (ticket !== seq) return
    data.value = null
    message.value = messageOf(e, '暂时无法汇总，请重试。')
  } finally {
    if (ticket === seq) loading.value = false
  }
}
async function download() {
  if (exporting.value || loading.value || !props.active) return
  const include = titles.value
  if (
    !confirm(
      '将导出全案任务和账号编号' +
        (include ? '，包含案件名和任务标题' : '，隐藏案件名和任务标题') +
        '。确认生成未加密的 Word 文件？',
    )
  )
    return
  const ticket = ++seq
  exporting.value = true
  message.value = ''
  try {
    const [{ progressDocument }, { save }, current] = await Promise.all([
      import('./progressDocument'),
      import('./files'),
      snapshot(include),
    ])
    if (ticket !== seq) return
    const file = await progressDocument(current, include ? props.project.name : null)
    if (ticket !== seq) return
    save(file, '案件进度表-' + current.caseId + '-' + current.today + '.docx')
    message.value = '已请求下载 ' + current.items.length + ' 项任务，请确认文件已保存。'
  } catch (e) {
    if (ticket === seq) message.value = messageOf(e, '导出失败，请重新检查网络和权限。')
  } finally {
    if (ticket === seq) exporting.value = false
  }
}
watch(() => props.tick, load)
watch(
  () => props.active,
  (active) => (active ? load() : clear()),
)
onBeforeUnmount(clear)
</script>
<style scoped>
.handoff {
  margin-top: 12px;
}
.handoff label {
  display: block;
  margin-top: 12px;
}
.recap {
  display: flex;
  gap: 6px 12px;
  align-items: center;
  flex-wrap: wrap;
  margin: 12px 0;
}
.people {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 215px), 1fr));
  gap: 10px;
  margin-bottom: 12px;
  max-height: 340px;
  overflow: auto;
}
.people article {
  padding: 12px;
  background: #f2f7f5;
  border-radius: 8px;
  font-size: 14px;
}
.people .row {
  justify-content: space-between;
  margin: 0 0 4px;
}
</style>
