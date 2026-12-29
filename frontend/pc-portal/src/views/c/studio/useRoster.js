import { computed, onMounted, ref } from 'vue'
import request from '@/api/request'
import { eligible, memberName } from './team'

export function useRoster(enabled = true) {
  const roster = ref([]),
    rosterError = ref(false),
    loadingRoster = ref(false)
  const handlers = computed(() => eligible(roster.value, 'HANDLER'))
  const reviewers = computed(() => eligible(roster.value, 'REVIEWER'))
  const display = (id) => memberName(roster.value.find((row) => row.id === id))
  async function reloadRoster() {
    if (loadingRoster.value) return
    loadingRoster.value = true
    rosterError.value = false
    try {
      roster.value = await request.get('/user/board/roster', { quiet: true })
    } catch {
      roster.value = []
      rosterError.value = true
    } finally {
      loadingRoster.value = false
    }
  }
  if (enabled) onMounted(reloadRoster)
  return { roster, handlers, reviewers, display, reloadRoster, rosterError, loadingRoster }
}
