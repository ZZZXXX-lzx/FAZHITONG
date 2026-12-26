import { onBeforeUnmount, onMounted, ref } from 'vue'

// Calendar deadlines use Beijing time (UTC+08), even on a device in a different zone.
const dayMs = 86400000
const shift = 8 * 3600000
const dateOf = now => new Date(now + shift).toISOString().slice(0, 10)

export function useBusinessDay(onChange) {
  const today = ref(dateOf(Date.now()))
  let timer

  function sync() {
    clearTimeout(timer)
    const now = Date.now()
    const value = dateOf(now)
    // Leave a short margin for the backend to cross midnight as well.
    timer = setTimeout(sync, dayMs - (now + shift) % dayMs + 1000)
    if (today.value !== value) {
      today.value = value
      onChange?.()
    }
  }

  function resume() {
    if (!document.hidden) sync()
  }

  onMounted(() => {
    sync()
    document.addEventListener('visibilitychange', resume)
    window.addEventListener('pageshow', resume)
  })
  onBeforeUnmount(() => {
    clearTimeout(timer)
    document.removeEventListener('visibilitychange', resume)
    window.removeEventListener('pageshow', resume)
  })
  return today
}
