import { unzipSync } from 'fflate'
import ocrWorker from 'tesseract.js/dist/worker.min.js?url'
import ocrCore from 'tesseract.js-core/tesseract-core-lstm.wasm.js?url'

import pdfWorker from 'pdfjs-dist/build/pdf.worker.min.mjs?url'

const abs = (path) => new URL(path, document.baseURI).href
export async function readFile(file, notify) {
  if (file.size > 15 * 1024 * 1024) throw Error('单份材料限 15 MB')
  let worker
  const ocr = async (input) => {
    if (!worker) {
      notify('正在加载本机中文识别引擎')
      const { createWorker } = await import('tesseract.js')
      worker = await createWorker('chi_sim', 1, {
        workerPath: abs(ocrWorker),
        corePath: abs(ocrCore),
        langPath: abs(import.meta.env.BASE_URL + 'ocr'),
        workerBlobURL: false,
        cacheMethod: 'none',
      })
    }
    return (await worker.recognize(input)).data.text.replace(/([\u4e00-\u9fff]) +(?=[\u4e00-\u9fff])/g, '$1')
  }
  let text = '',
    pages = 1,
    pdf,
    loading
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
      loading = lib.getDocument({ data: await file.arrayBuffer(), isEvalSupported: false })
      pdf = await loading.promise
      pages = pdf.numPages
      if (pages > 100) throw Error('请拆分为每份 100 页以内的 PDF')
      for (let i = 1; i <= pages; i++) {
        notify('正在读取第 ' + i + ' / ' + pages + ' 页')
        const page = await pdf.getPage(i)
        let s = (await page.getTextContent()).items
          .map((t) => (t.str || '') + (t.hasEOL ? '\n' : ''))
          .join('')
        if (!s.trim()) {
          const canvas = document.createElement('canvas')
          const view = page.getViewport({ scale: 1 })
          const viewport = page.getViewport({ scale: Math.min(2, 2400 / Math.max(view.width, view.height)) })
          canvas.width = viewport.width
          canvas.height = viewport.height
          await page.render({ canvas, canvasContext: canvas.getContext('2d'), viewport })
          pdf = await loading.promise
          s = await ocr(canvas)
        }
        text += '\n【第' + i + '页】\n' + (s.trim() || '未识别，请核对原件')
        page.cleanup()
      }
    } else if (/^image\/(png|jpeg|webp)$/.test(file.type)) text = await ocr(file)
    else throw Error('请选择 PDF、DOCX、TXT、CSV、MD 或图片')
    if (!text.trim() || text.length > 300000) throw Error('未提取到正文或超过 30 万字，请检查或拆分')
    return { name: file.name, text: text.trim(), pages, purpose: '', origin: '', verified: false }
  } finally {
    await worker?.terminate()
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
