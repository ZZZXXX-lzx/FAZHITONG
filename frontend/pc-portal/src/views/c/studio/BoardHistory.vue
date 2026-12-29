<template>
  <div class="timeline">
    <p v-if="!items.length && !loading && !error">暂无可见的操作记录。</p>
    <div v-for="e in items" :key="e.id" class="event">
      <small>{{ e.createdAt }}　#{{ e.actorId }} · 版本 {{ e.revision }}</small>
      <div>
        <b>{{ actionName(task || e, e.action) }}</b><span v-if="!task">　{{ e.title }}</span>
      </div>
      <pre v-if="e.note">{{ content(e) }}</pre>
    </div>
    <p v-if="error" role="alert">{{ error }}</p>
    <button v-if="more || error" :disabled="loading" @click="load(!!error && !!caseId)">
      {{ loading ? '载入中…' : '查看更早记录' }}
    </button>
  </div>
</template>
<script setup>
import { ref, watch } from 'vue'
import request from '@/api/request'
import { actionName, audiences } from './board'
const props = defineProps({ task: Object, caseId: Number, tick: Number })
const items = ref([]),
  more = ref(false),
  error = ref(''),
  loading = ref(false)
let epoch = 0,
  total = null
function content(e) {
  return ['ADD_FILE', 'PERMIT', 'REMOVE_FILE'].includes(e.action)
    ? e.note.replace(/OWNER|HANDLER|REVIEWER|BOTH/g, (key) => audiences[key])
    : e.note
}
async function load(replace = false) {
  const seq = ++epoch
  error.value = ''
  loading.value = true
  try {
    const url = props.task ? props.task.id : 'cases/' + props.caseId
    const page = await request.get('/user/board/' + url + '/history', {
      params: { before: replace ? undefined : items.value.at(-1)?.id },
      quiet: true,
    })
    if (seq === epoch) {
      if (replace) {
        if (total === page.total && items.value[0]?.id === page.items[0]?.id) return
        total = page.total
        items.value = page.items
      } else items.value.push(...page.items)
      more.value = page.more
    }
  } catch {
    if (seq === epoch) {
      if (replace) {
        total = null
        items.value = []
        more.value = false
      }
      error.value = '无法获取记录，请重试'
    }
  } finally {
    if (seq === epoch) loading.value = false
  }
}
watch(
  () => [props.task?.id, props.task?.revision, props.task?.history?.items[0]?.id, props.caseId],
  ([id, revision, eid, c], old) => {
    if (old && old[0] === id && old[1] === revision && old[2] === eid && old[3] === c) return
    epoch++
    items.value = [...(props.task?.history?.items || [])]
    more.value = !!props.task?.history?.more
    error.value = ''
    loading.value = false
    total = null
    if (!props.task) load(true)
  },
  { immediate: true },
)
watch(
  () => props.tick,
  () => {
    if (props.caseId) load(true)
  },
)
</script>
<style scoped>
.timeline {
  margin: 12px 4px 0;
  padding-left: 16px;
  border-left: 2px solid #d5e6df;
}
.event {
  position: relative;
  padding: 0 0 12px;
}
.event:before {
  content: '';
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: #138475;
  position: absolute;
  top: 8px;
  left: -21px;
}
.event pre {
  margin: 2px 0 0;
  color: #3d514d;
}
</style>
