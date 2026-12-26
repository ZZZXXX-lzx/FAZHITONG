import { computed, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { agendaApi } from '@/api'
import { useBusinessDay } from '@/composables/useBusinessDay'
import { usePagedQuery } from '@/composables/usePagedQuery'
import { readAgenda, agendaQuery, agendaViews, kindsFor, monthLabel, dayLabel, sources } from '@/utils/agenda'

export function useAgenda(role) {
  const route = useRoute(), router = useRouter()
  const keyword = ref(''), applied = ref(''), summary = ref(null)
  const localDay = useBusinessDay(() => read())
  const today = computed(() => summary.value?.today || localDay.value)
  const state = computed(() => readAgenda(route.query, role, localDay.value))
  const filters = computed(() => state.value?.filters || {})
  const invalid = computed(() => !state.value)
  const kinds = computed(() => kindsFor(role, filters.value))
  const hasLinked = computed(() => Boolean(filters.value.caseId || filters.value.contractId))
  const tabs = computed(() => {
    const options = [['MONTH', Number(filters.value.month?.slice(5)) + ' 月全部', 'month'], ['WEEK', '未来 7 天', 'week']]
    const available = agendaViews(kinds.value, filters.value.kind)
    if (available.includes('OVERDUE')) options.push(['OVERDUE', '已逾期', 'overdue'])
    if (available.includes('UNDATED')) options.push(['UNDATED', '未定日期', 'undated'])
    return options
  })
  const label = computed(() => {
    const { month, day, view } = filters.value
    if (!month) return ''
    if (view === 'MONTH') return monthLabel(month)
    if (view === 'DAY') return day.slice(0,4) + '年' + dayLabel(day)
    return { WEEK: '未来 7 天（含今天）', OVERDUE: '逾期待处理', UNDATED: '未定日期的待办' }[view]
  })
  const dirty = computed(() => applied.value !== keyword.value.trim())
  const criteria = computed(() => ({ ...filters.value, keyword: applied.value || undefined }))
  const { load, loading, page, rows, total, size, error, reset } = usePagedQuery(async params => {
    const data = await agendaApi.list({ ...criteria.value, ...params })
    const { records, ...counts } = data
    return { ...records, summary: counts }
  }, 8)

  const query = computed(() => agendaQuery(filters.value, page.value))
  const scope = computed(() => [label.value, sources[filters.value.kind], summary.value?.linkedTitle,
    filters.value.itemId && '单项 #' + filters.value.itemId,
    applied.value && '关键词“' + applied.value + '”'].filter(Boolean).join(' · '))

  async function read() {
    if (!state.value) { reset(); summary.value = null; return }
    const next = state.value.page
    const result = await load(next)
    if (result) {
      summary.value = result.summary
      if (result.page !== next) router.replace({ query: agendaQuery(filters.value, result.page) })
    } else if (error.value) summary.value = null
  }
  function navigate(next, index = 1) {
    const query = agendaQuery(next, index)
    if (router.resolve({ query }).fullPath === route.fullPath) return read()
    return router.replace({ query })
  }
  function apply(patch = {}, index = 1) {
    const next = { ...filters.value, itemId: undefined, ...patch }
    if (next.view !== 'DAY' && !agendaViews(kinds.value, next.kind).includes(next.view)) next.view = 'MONTH'
    return navigate(next, index)
  }
  function byMonth(month) { return apply({ month, view: 'MONTH', day: undefined }) }
  function byDay(day) { return apply({ month: day.slice(0, 7), day, view: 'DAY' }) }
  function byView(view) {
    const month = view === 'WEEK' ? today.value.slice(0,7) : filters.value.month
    return apply({ view, month, day: undefined })
  }
  function search() {
    applied.value = keyword.value.trim()
    return apply()
  }
  function clear() {
    keyword.value = applied.value = ''
    return navigate({ month: today.value.slice(0,7), view: 'MONTH' })
  }
  function saved(item) {
    keyword.value = applied.value = ''
    const { contractId, caseId, kind, month } = filters.value
    return navigate({
      view: item.date ? 'DAY' : 'UNDATED',
      month: item.date?.slice(0,7) || month,
      day: item.date || undefined,
      caseId: caseId === item.caseId ? caseId : null,
      contractId: contractId === item.contractId ? contractId : null,
      kind: kind === item.kind ? kind : 'ALL',
    })
  }
  watch(() => route.query, read)
  onMounted(read)
  return { read, keyword, applied, summary, filters, today, kinds, tabs, label, dirty, hasLinked, invalid,
    rows, size, page, total, loading, error, navigate, apply, byMonth, byDay, byView, search, clear, saved, query,
    scope, criteria }
}
