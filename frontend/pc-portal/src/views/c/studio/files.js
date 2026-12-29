import { unzipSync } from 'fflate'
import { startOcr } from './ocr'
import ocrWorker from 'tesseract.js/dist/worker.min.js?url'
import ocrCore from 'tesseract.js-core/tesseract-core-lstm.wasm.js?url'

import pdfWorker from 'pdfjs-dist/build/pdf.worker.min.mjs?url'

const abs = (path) => new URL(path, document.baseURI).href
export async function readFile(file, notify, signal) {
  signal?.throwIfAborted()
  if (file.size > 15 * 1024 * 1024) throw Error('单份材料限 15 MB')
  let worker
  const ocr = async (input) => {
    if (!worker) {
      notify('正在加载本机中文识别引擎')
      worker = await startOcr({
        workerPath: abs(ocrWorker),
        corePath: abs(ocrCore),
        langPath: abs(import.meta.env.BASE_URL + 'ocr'),
        workerBlobURL: false,
        cacheMethod: 'none',
      }, signal)
    }
    return worker.recognize(input)
  }
  let text = '',
    pages = 1,
    loading,
    rendering
  const stopRender = () => rendering?.cancel()
  signal?.addEventListener('abort', stopRender, { once: true })
  try {
    if (/\.(txt|md|csv)$/i.test(file.name)) text = await file.text()
    else if (/\.docx$/i.test(file.name)) {
      const xml = unzipSync(new Uint8Array(await file.arrayBuffer()), {
        filter: (f) => f.name === 'word/document.xml' && f.originalSize < 10000000,
      })['word/document.xml']
      if (!xml) throw Error('未找到可读取的 Word 正文或内容过大')
      const doc = new DOMParser().parseFromString(new TextDecoder().decode(xml), 'application/xml')
      text = Array.from(doc.getElementsByTagNameNS('*', 'p'), (p) => p.textContent).join('\n')
    } else if (/\.pdf$/i.test(file.name)) {
      const lib = await import('pdfjs-dist')
      lib.GlobalWorkerOptions.workerSrc = abs(pdfWorker)
      const data = await file.arrayBuffer()
      signal?.throwIfAborted()
      loading = lib.getDocument({ data, isEvalSupported: false })
      const pdf = await loading.promise
      pages = pdf.numPages
      if (pages > 100) throw Error('请拆分为每份 100 页以内的 PDF')
      for (let i = 1; i <= pages; i++) {
        signal?.throwIfAborted()
        notify('正在读取第 ' + i + ' / ' + pages + ' 页')
        const page = await pdf.getPage(i)
        let s = (await page.getTextContent()).items
          .map((t) => (t.str || '') + (t.hasEOL ? '\n' : ''))
          .join('')
        signal?.throwIfAborted()
        if (!s.trim()) {
          const canvas = document.createElement('canvas')
          const view = page.getViewport({ scale: 1 })
          const viewport = page.getViewport({ scale: Math.min(2, 2400 / Math.max(view.width, view.height)) })
          canvas.width = viewport.width
          canvas.height = viewport.height
          // Rendering is asynchronous even when the document has already loaded.
          // A warm OCR engine can otherwise read the next page before it is drawn.
          try {
            rendering = page.render({ canvas, canvasContext: canvas.getContext('2d'), viewport })
            await rendering.promise
            rendering = null
            signal?.throwIfAborted()
            s = await ocr(canvas)
          } finally {
            rendering = null
            canvas.width = canvas.height = 0
          }
        }
        text += '\n【第' + i + '页】\n' + (s.trim() || '未识别，请核对原件')
        page.cleanup()
      }
    } else if (/^image\/(png|jpeg|webp)$/.test(file.type)) text = await ocr(file)
    else throw Error('请选择 PDF、DOCX、TXT、CSV、MD 或图片')
    if (!text.trim() || text.length > 300000) throw Error('未提取到正文或超过 30 万字，请检查或拆分')
    return { name: file.name, text: text.trim(), pages, purpose: '', origin: '', verified: false }
  } finally {
    signal?.removeEventListener('abort', stopRender)
    worker?.terminate()
    await loading?.destroy()
  }
}
export function save(blob, name) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 30000)
}
export async function word(text, name) {
  const { Document, Paragraph, Packer, HeadingLevel } = await import('docx')
  const children = text
    .split('\n')
    .map(
      (line, i) =>
        new Paragraph({
          text: line,
          heading: i === 0 ? HeadingLevel.TITLE : line.startsWith('◆') ? HeadingLevel.HEADING_1 : undefined,
          spacing: { after: 100 },
        }),
    )
  save(await Packer.toBlob(new Document({ sections: [{ children }] })), name + '.docx')
}
