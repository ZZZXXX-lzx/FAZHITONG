import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import vm from 'node:vm'

async function setup(name, globals = {}) {
  const source = await readFile(new URL('../pc-portal/src/composables/' + name + '.js', import.meta.url), 'utf8')
  let unmount, mount
  const context = vm.createContext(globals)
  const module = new vm.SourceTextModule(source, { context })
  await module.link(() => new vm.SyntheticModule(['ref', 'onBeforeUnmount', 'onMounted'], function () {
    this.setExport('ref', value => ({ value }))
    this.setExport('onMounted', callback => { mount = callback })
    this.setExport('onBeforeUnmount', callback => { unmount = callback })
  }, { context }))
  await module.evaluate()
  return (...args) => {
    const result = module.namespace[name](...args)
    mount?.()
    return { result, unmount }
  }
}

test('北京时间跨年和休眠唤醒时只刷新一次，退出页面后释放定时器', async () => {
  let now = Date.parse('2026-12-31T15:59:59Z'), refreshed = 0
  const listeners = new Map(), timers = new Map()
  const events = {
    addEventListener(name, fn) { listeners.set(name, fn) },
    removeEventListener(name, fn) { if (listeners.get(name) === fn) listeners.delete(name) },
  }
  const useBusinessDay = await setup('useBusinessDay', {
    Date: class extends Date { static now() { return now } },
    document: events, window: events,
    setTimeout(fn, ms) { timers.set(fn, ms); return fn },
    clearTimeout(fn) { timers.delete(fn) },
  })
  const { result: today, unmount } = useBusinessDay(() => refreshed++)
  assert.equal(today.value, '2026-12-31')
  const [[midnight, ms]] = timers
  assert.equal(ms, 2000)
  now += ms
  midnight()
  assert.equal(today.value, '2027-01-01')
  assert.equal(refreshed, 1)
  events.hidden = true
  now += 86400000 * 2
  listeners.get('visibilitychange')()
  assert.equal(refreshed, 1)
  events.hidden = false
  listeners.get('visibilitychange')()
  listeners.get('pageshow')()
  assert.equal(today.value, '2027-01-03')
  assert.equal(refreshed, 2)
  assert.equal(timers.size, 1)
  unmount()
  assert.equal(timers.size + listeners.size, 0)
})

test('页数减少时恢复到末页，过期响应和重置前的错误不能覆盖新筛选', async () => {
  const usePagedQuery = await setup('usePagedQuery')
  let release, fail
  const { result: panel, unmount } = usePagedQuery(({ page }) => {
    if (page === 1) return new Promise((resolve, reject) => { release = resolve; fail = reject })
    return { total: 12, list: page === 2 ? ['当前页'] : [] }
  })
  const stale = panel.load(1)
  const current = await panel.load(3)
  assert.equal(current.list[0], '当前页')
  release({ total: 1, list: ['过期页'] })
  assert.equal(await stale, undefined)
  assert.equal(panel.rows.value[0], '当前页')
  assert.equal(panel.page.value, 2)
  const pending = panel.load(1)
  panel.reset()
  fail(new Error('offline'))
  await pending
  assert.equal(panel.error.value, false)
  assert.equal(panel.loading.value, false)
  assert.equal(panel.total.value, 0)
  const last = panel.load(1)
  unmount()
  release({ total: 1, list: ['已离开'] })
  assert.equal(await last, undefined)
  assert.equal(panel.rows.value.length, 0)
})
