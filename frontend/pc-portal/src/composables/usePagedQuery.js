import { ref, onBeforeUnmount } from 'vue'

// Keep the current page valid after a delete, and discard late responses from prior filters.
export function usePagedQuery(fetchPage, size = 10) {
  const page = ref(1), total = ref(0), rows = ref([])
  const loading = ref(false), error = ref(false)
  let version = 0, active = true

  function reset() {
    version++
    page.value = 1
    total.value = 0
    rows.value = []
    error.value = loading.value = false
  }

  async function load(next = page.value, silent = false) {
    if (!active || (silent && loading.value)) return
    const request = ++version
    page.value = next
    if (!silent) {
      loading.value = true
      error.value = false
      rows.value = []
    }
    try {
      const result = await fetchPage({ page: next, size })
      if (version !== request) return
      const last = Math.max(1, Math.ceil(result.total / size))
      if (next > last) return load(last)
      error.value = false
      total.value = result.total
      rows.value = result.list
      return result
    } catch {
      if (!silent && request === version) { total.value = 0; error.value = true }
    } finally {
      if (request === version) loading.value = false
    }
  }
  onBeforeUnmount(() => { active = false; version++ })
  return { rows, page, size, total, loading, error, load, reset }
}
