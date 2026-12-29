import { onBeforeUnmount, ref } from 'vue'
import request from '@/api/request'
import { messageOf } from './board'

export const endpoint = '/user/board/handover'

export function useHandoverList(resource, params) {
  const result = ref(null),
    busy = ref(false),
    error = ref(''),
    page = ref(1)
  let sequence = 0
  onBeforeUnmount(() => sequence++)
  async function load(n = 1) {
    const current = ++sequence
    page.value = n
    busy.value = true
    error.value = ''
    // Never show rows for a previous case, account or action while the next query is in flight.
    result.value = null
    const body = { ...params(), page: n }
    try {
      const data =
        resource === 'receipts'
          ? await request.get(endpoint + '/receipts', { params: body, quiet: true })
          : await request.post(endpoint + '/' + resource, body, { quiet: true })
      if (current !== sequence) return
      if (!data.items.length && n > 1) return load(1)
      result.value = data
    } catch (e) {
      if (current === sequence) error.value = messageOf(e, '清单暂时无法读取，请重试。')
    } finally {
      if (current === sequence) busy.value = false
    }
  }
  return { result, busy, error, page, load }
}
