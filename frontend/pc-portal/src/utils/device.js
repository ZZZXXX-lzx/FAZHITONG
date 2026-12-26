import { onBeforeUnmount, ref } from 'vue'

// Respond to resizing, orientation changes and split-screen layouts.
export function useMobile() {
  const media = globalThis.matchMedia?.('(max-width: 760px)')
  const mobile = ref(media?.matches ?? false)
  function update(event) { mobile.value = event.matches }
  media?.addEventListener('change', update)
  onBeforeUnmount(() => media?.removeEventListener('change', update))
  return mobile
}
