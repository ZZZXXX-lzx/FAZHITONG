import { onMounted, onUnmounted, ref } from 'vue'
import { contractApi } from '@/api'

// Keep list filters separate from workspace-wide totals, including beyond the first page.
export function useLedger(fetchPage, getFilters, withSummary = false) {
  const records = ref([])
  const total = ref(0)
  const page = ref(1)
  const pageSize = 20
  const summary = ref({})
  const loading = ref(false)
  const failed = ref(false)
  let generation = 0

  async function load(target = page.value) {
    const request = ++generation
    loading.value = true
    failed.value = false
    const [rows, stats] = await Promise.allSettled([
      fetchPage({ ...getFilters(), page: target, size: pageSize }),
      withSummary ? contractApi.summary() : null,
    ])
    if (request !== generation) return
    summary.value = stats.value || {}
    failed.value = rows.status === 'rejected'
    const count = rows.value?.total || 0
    const lastPage = Math.max(1, Math.ceil(count / pageSize))
    if (!failed.value && target > lastPage) return load(lastPage)
    total.value = count
    records.value = rows.value?.list || []
    page.value = target
    loading.value = false
  }
  onMounted(() => load())
  onUnmounted(() => { ++generation })
  return { records, page, pageSize, total, summary, loading, failed, load }
}

export function ledgerDate(date) {
  return date ? date.slice(0, 10) + 'T00:00:00' : null
}
