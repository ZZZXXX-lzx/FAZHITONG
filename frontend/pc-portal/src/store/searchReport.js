import request from '@/api/request'
import { validateReport } from '@/utils/accountReport'
import { defineStore } from 'pinia'
import { ref, watch } from 'vue'
import { useUserStore } from './user'
import { mergeArticles } from '@/utils/searchReport'

export const useSearchReport = defineStore('searchReport', () => {
  const items = ref([])
  const name = ref('')
  const notes = ref('')
  const date = ref('')
  const user = useUserStore()
  const revision = ref(null)
  const syncing = ref(false)
  const message = ref('')
  const paused = ref(false)
  const dirty = ref(false)
  let timer, generation = 0
  function detach() {
    clearTimeout(timer)
    generation++
    revision.value = null
    paused.value = dirty.value = syncing.value = false
    message.value = ''
  }
  function clear() {
    detach()
    items.value = []
    name.value = notes.value = date.value = ''
  }
  watch(() => user.token, clear, { flush: 'sync' })
  const snapshot = () => JSON.stringify({
    schema: 1, items: items.value, name: name.value, notes: notes.value, date: date.value,
  })
  function pause() {
    clearTimeout(timer)
    paused.value = true
    message.value = '已暂停，仅保留本页修改'
  }
  function queue() {
    clearTimeout(timer)
    dirty.value = true
    message.value = '尚未保存'
    if (!syncing.value && !paused.value) timer = setTimeout(() => sync('save'), 1000)
  }
  watch([items, name, date, notes], () => {
    if (revision.value) queue()
  }, { deep: true, flush: 'sync' })

  function warnUnsaved(event) {
    event.preventDefault()
    event.returnValue = true
  }
  watch(() => dirty.value || syncing.value, pending => {
    if (pending) window.addEventListener('beforeunload', warnUnsaved)
    else window.removeEventListener('beforeunload', warnUnsaved)
  })

  async function sync(action) {
    if (!user.token || syncing.value) return
    clearTimeout(timer)
    const session = generation
    const before = snapshot()
    const url = '/case/research/report'
    const config = { quiet: true }
    syncing.value = true
    try {
      if (action === 'load') {
        const data = await request.get(url, config)
        if (generation !== session) return
        if (!data?.revision) {
          detach()
          message.value = '账号暂无草稿，已保留本页内容'
          return
        }
        const saved = validateReport(JSON.parse(data.payload))
        if (snapshot() !== before) throw Error('读取期间本页有修改，请重新读取')
        revision.value = null
        items.value = saved.items
        name.value = saved.name
        notes.value = saved.notes
        date.value = saved.date
        revision.value = data.revision
      } else if (action === 'delete') {
        await request.delete(url, { ...config, params: { revision: revision.value } })
        if (generation !== session) return
        detach()
        message.value = '账号草稿已删除，本页仍可编辑'
        return
      } else {
        const report = validateReport(JSON.parse(before))
        const next = await request.put(url, { revision: revision.value, report }, config)
        if (generation !== session) return
        revision.value = next
      }
      paused.value = dirty.value = false
      message.value = action === 'load' ? '已读取账号草稿' : '已保存到账号'
      if (action === 'save' && snapshot() !== before) {
        syncing.value = false
        queue()
      }
    } catch (error) {
      if (generation !== session) return
      if (action === 'save' || dirty.value) {
        dirty.value = true
        message.value = '未保存，请导出或重试。'
      } else message.value = '操作失败，已保留本页内容。'
      message.value += error.response?.data?.msg || error.message
    } finally {
      if (generation === session) syncing.value = false
    }
  }
  function restoreVersion(saved) {
    if (syncing.value) return
    clear()
    items.value = saved.items
    name.value = saved.name
    notes.value = saved.notes
    date.value = saved.date
    message.value = "已载入历史版本，仅在本页编辑"
  }
  function addArticles(law, rows, ids) {
    items.value = mergeArticles(items.value, law, rows, ids)
  }
  return { items, name, notes, date, snapshot, restoreVersion, clear, addArticles, revision, sync, syncing, dirty, message, paused, pause }
})
