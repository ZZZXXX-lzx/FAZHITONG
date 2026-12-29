import { onScopeDispose, ref } from 'vue'

// Keep the sidebar and the data lists on the same breakpoint, including rotation.
export function useCompact() {
  const screen = window.matchMedia('(max-width: 980px)')
  const compact = ref(screen.matches)
  const update = () => { compact.value = screen.matches }
  screen.addEventListener('change', update)
  onScopeDispose(() => screen.removeEventListener('change', update))
  return compact
}
