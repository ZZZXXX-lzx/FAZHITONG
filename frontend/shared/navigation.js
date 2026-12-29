import { localPath } from './redirect.js'

// Install after access checks. Vue Router resolves and caches only successfully
// loaded views. Returning false keeps the current view (and any drafts) intact.
export function installPageLoading(router, loadRouteLocation, notice) {
  let attempt = 0
  router.beforeEach(async (to, from) => {
    const id = ++attempt
    const title = to.meta.title || '目标页面'
    notice.value = null
    const timer = setTimeout(() => {
      if (id === attempt) notice.value = { title, loading: true }
    }, 350)
    try {
      await loadRouteLocation(to)
      if (id === attempt) notice.value = null
    } catch (error) {
      if (id === attempt) {
        // Browser module failures can be cached for the current document.
        // A normal same-origin link retries in a fresh document, without a reload loop.
        notice.value = {
          title,
          href: localPath(to.fullPath) ? to.fullPath : '/',
          initial: !from.matched.length,
        }
        console.warn('页面加载失败', to.name, error)
      }
      return false
    } finally {
      clearTimeout(timer)
    }
  })
}
