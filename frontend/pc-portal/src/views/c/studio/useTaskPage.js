import { computed, ref, watch, onUnmounted } from 'vue'
import request from '@/api/request'
import { messageOf } from './board'

// The first page is part of the task snapshot. Never mix pages from different revisions.
export function useTaskPage(props, emit, field) {
  const extra = ref(null),
    page = ref(1),
    loading = ref(false),
    error = ref(''),
    resolved = ref(false)
  const data = computed(() => extra.value || props.task[field])
  const endpoint = computed(() => '/user/board/' + props.task.id + '/' + field)
  let version = 0
  function reset() {
    version++
    loading.value = false
    resolved.value = false
    error.value = ''
    extra.value = null
    page.value = 1
  }
  async function load(n, archived = resolved.value) {
    if (n === 1 && !archived) return reset()
    const seq = ++version
    const revision = props.task.revision
    error.value = ''
    loading.value = true
    try {
      const result = await request.get(endpoint.value, {
        params: { page: n, resolved: archived || undefined },
        quiet: true,
      })
      if (seq !== version) return
      if (revision !== result.revision) {
        error.value = '任务已更新，正在重新读取。'
        emit('refresh')
        return
      }
      resolved.value = archived
      extra.value = result
      page.value = n
    } catch (e) {
      if (seq !== version) return
      error.value = messageOf(e, '读取失败，请重试。')
      if ([401, 403, 404].includes(e.response?.status)) emit('refresh')
    } finally {
      if (seq === version) loading.value = false
    }
  }
  watch(() => props.task.revision, reset)
  onUnmounted(() => version++)
  return { page, data, resolved, load, error, loading, endpoint }
}
