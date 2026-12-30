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
  function clear() {
    items.value = []
    name.value = notes.value = date.value = ''
  }
  watch(() => user.token, clear, { flush: 'sync' })
  function addArticles(law, rows, ids) {
    items.value = mergeArticles(items.value, law, rows, ids)
  }
  return { items, name, notes, date, clear, addArticles }
})
