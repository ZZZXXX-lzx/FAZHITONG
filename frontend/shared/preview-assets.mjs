// Vite serves files first, then rewrites unmatched URLs to /index.html.
// Check the original path after static handling so a missing chunk never
// becomes a successful HTML response. Leave history routes to the SPA.
function missingAsset(req, res, next) {
  if (req.method !== 'GET' && req.method !== 'HEAD') return next()
  let path
  try {
    path = decodeURIComponent((req.originalUrl || req.url).split(/[?#]/, 1)[0])
  } catch {
    return next()
  }
  if (!/^\/(?:(?:assets|ocr)(?:\/|$)|[^/]+\.(?:m?js|css|svg|webmanifest|wasm)$)/i.test(path)) {
    return next()
  }
  res.statusCode = 404
  res.setHeader('Cache-Control', 'no-store')
  res.end()
}

export const previewAssets = {
  name: 'preview-asset-errors',
  configurePreviewServer({ middlewares }) {
    return () => { middlewares.use(missingAsset) }
  },
}
