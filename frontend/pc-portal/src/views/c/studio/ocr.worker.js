import { createWorker } from 'tesseract.js'

let worker
const fail = () => self.postMessage({ failed: true })
self.onmessage = async ({ data }) => {
  try {
    if (data.options) {
      // Some initialization failures only reach errorHandler.
      worker = await createWorker('chi_sim', 1, { ...data.options, errorHandler: fail })
      self.postMessage({ ready: true })
    } else {
      const result = await worker.recognize(data.image)
      self.postMessage({ text: result.data.text })
    }
  } catch {
    fail()
  }
}
