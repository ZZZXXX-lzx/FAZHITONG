import test from 'node:test'
import assert from 'node:assert/strict'
import { startOcr } from '../pc-portal/src/views/c/studio/ocr.js'

function fakeWorker(t) {
  const original = globalThis.Worker
  const state = { messages: [], stopped: 0 }
  t.after(() => {
    if (original) globalThis.Worker = original
    else delete globalThis.Worker
  })
  globalThis.Worker = class {
    constructor() { state.current = this }
    postMessage(message) { state.messages.push(message) }
    terminate() { state.stopped++ }
  }
  return state
}

test('中文识别启动失败或脚本异常会清理工作线程', async t => {
  const state = fakeWorker(t)
  const failed = startOcr({})
  state.current.onmessage({ data: { failed: true } })
  await assert.rejects(failed, /中文识别引擎加载失败/)
  const broken = startOcr({})
  let handled = false
  state.current.onerror({ preventDefault() { handled = true } })
  await assert.rejects(broken, /中文识别引擎加载失败/)
  assert.equal(handled, true)
  assert.equal(state.stopped, 2)
})

test('长时间无响应的引擎不阻塞下一批，初始化和单页识别各有超时', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const state = fakeWorker(t)
  const stalled = startOcr({})
  t.mock.timers.tick(45000)
  await assert.rejects(stalled, /加载失败/)
  assert.equal(state.stopped, 1)
  const retry = startOcr({})
  state.current.onmessage({ data: { ready: true } })
  const session = await retry
  const image = session.recognize(new Blob())
  t.mock.timers.tick(120000)
  await assert.rejects(image, /超时/)
  session.terminate()
  assert.equal(state.stopped, 2)
})

test('停止加载立即生效，迟到的就绪通知不能恢复已取消的导入', async t => {
  const state = fakeWorker(t)
  const controller = new AbortController()
  const pending = startOcr({}, controller.signal)
  controller.abort()
  state.current.onmessage({ data: { ready: true } })
  await assert.rejects(pending, { name: 'AbortError' })
  assert.equal(state.stopped, 1)
})

test('同一份扫描件复用引擎，正文保留空行，停止时中止当前页', async t => {
  const state = fakeWorker(t)
  const controller = new AbortController()
  const start = startOcr({ langPath: '/ocr' }, controller.signal)
  const worker = state.current
  worker.onmessage({ data: { ready: true } })
  const session = await start
  const result = session.recognize(new Blob())
  worker.onmessage({ data: { text: '资 料\n\n合同金额 12800 元' } })
  assert.equal(await result, '资料\n\n合同金额 12800 元')
  const next = session.recognize(new Blob())
  controller.abort()
  await assert.rejects(next, { name: 'AbortError' })
  session.terminate()
  assert.equal(state.messages.length, 3)
  assert.equal(state.stopped, 1)
})
