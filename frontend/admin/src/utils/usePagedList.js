import { ref, onMounted, onUnmounted } from 'vue'

export function usePagedList(fetch, readFilters = () => ({}), size = 20) {
  const rows = ref([])
  const page = ref(1)
  const total = ref(0)
  const loading = ref(false)
  const failed = ref(false)
  let requestId = 0
  let filters = {}

  async function load(target = page.value) {
    const request = ++requestId
    loading.value = true
    failed.value = false
    try {
      const data = await fetch({ ...filters, page: target, size })
      if (request !== requestId) return
      const last = Math.max(1, Math.ceil(data.total / size))
      if (target > last) return load(last)
      page.value = target
      rows.value = data.list || []
      total.value = data.total
    } catch {
      if (request === requestId) { failed.value = true; rows.value = []; total.value = 0 }
    } finally {
      if (request === requestId) loading.value = false
    }
  }
  function search() {
    filters = readFilters()
    return load(1)
  }
  onMounted(search)
  onUnmounted(() => { ++requestId })
  return { rows, page, total, size, loading, failed, search, load }
}
