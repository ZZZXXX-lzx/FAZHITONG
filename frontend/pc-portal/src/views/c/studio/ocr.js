// The Tesseract worker is only exposed after startup. Own its parent worker so
// a failed language download or a stalled engine can also be stopped.
export async function startOcr(options, signal) {
  let engine
  const terminate = () => engine?.terminate()

  // readFile awaits each page before submitting the next one.
  async function request(message, timeout, failure) {
    signal?.throwIfAborted()
    let timer, cancel
    try {
      return await new Promise((resolve, reject) => {
        cancel = () => reject(signal.reason)
        signal?.addEventListener('abort', cancel, { once: true })
        function fail(event) {
          event?.preventDefault()
          reject(new Error(failure))
        }
        timer = setTimeout(fail, timeout)
        engine.onerror = engine.onmessageerror = fail
        engine.onmessage = ({ data }) => {
          if (data.failed) fail()
          else resolve(data.text)
        }
        engine.postMessage(message)
      })
    } finally {
      clearTimeout(timer)
      signal?.removeEventListener('abort', cancel)
    }
  }

  const unavailable = '中文识别引擎加载失败，请检查网络或更新客户端后重新导入。'
  try {
    engine = new Worker(new URL('./ocr.worker.js', import.meta.url), { type: 'module' })
    await request({ options }, 45000, unavailable)
  } catch {
    terminate()
    signal?.throwIfAborted()
    throw new Error(unavailable)
  }
  return {
    terminate,
    async recognize(input) {
      const image = input instanceof Blob ? input : await new Promise((resolve) => input.toBlob(resolve))
      if (!image) throw new Error('无法读取扫描页，请检查原件。')
      const text = await request({ image }, 120000, '该页识别失败或超时，请检查图片或拆分材料后重新导入。')
      return text.replace(/([\u4e00-\u9fff]) +(?=[\u4e00-\u9fff])/g, '$1')
    },
  }
}
