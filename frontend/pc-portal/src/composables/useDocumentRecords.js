import { onBeforeUnmount, onMounted, ref } from 'vue'
import { documentApi } from '@/api'

// Both callers key their records panel by session so changing accounts discards the list.
export function useDocumentRecords(size) {
  const records = ref([]), total = ref(0), page = ref(1)
  const loading = ref(false), error = ref(false)
  let version = 0
  async function load(nextPage = page.value) {
    const request = ++version
    loading.value = true
    error.value = false
    records.value = []
    page.value = nextPage
    try {
      const result = await documentApi.records({ page: nextPage, size })
      if (request !== version) return
      const last = Math.max(1, Math.ceil(result.total / size))
      if (nextPage > last) return load(last)
      records.value = result.list
      total.value = result.total
    } catch {
      if (request === version) {
        error.value = true
        total.value = 0
      }
    } finally {
      if (request === version) loading.value = false
    }
  }
  onMounted(() => load())
  onBeforeUnmount(() => { version++ })
  return { records, page, total, size, loading, error, load }
}

export function recordTime(time) {
  return time ? String(time).replace('T', ' ').slice(0, 16) : ''
}
