const path = require('node:path')
const { pathToFileURL } = require('node:url')

function loopback(port) {
  if (!/^\d{1,5}$/.test(port) || +port < 1 || +port > 65535) throw new Error('无效的本机服务端口')
  return 'http://127.0.0.1:' + port
}

function gatewayOrigin(env) {
  if (!env.FZT_GATEWAY_URL) return loopback(env.GATEWAY_PORT || 8080)
  const url = new URL(env.FZT_GATEWAY_URL)
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash || url.pathname !== '/') {
    throw new Error('FZT_GATEWAY_URL 应为 HTTPS 网关站点地址，例如 https://example.org')
  }
  return url.origin
}

// Only forward API requests to the configured gateway. Never pass file URLs,
// cookies, browser-origin headers or redirects through to another origin.
async function proxyApi(request, target, send) {
  const headers = new Headers()
  for (const key of ['accept', 'authorization', 'content-type']) {
    if (request.headers.has(key)) headers.set(key, request.headers.get(key))
  }
  try {
    const response = await send(target, {
      method: request.method, headers, body: request.body, duplex: 'half',
      redirect: 'error', signal: request.signal,
    })
    return new Response(response.body, {
      status: response.status,
      headers: {
        'Content-Type': response.headers.get('content-type') || 'application/octet-stream',
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'no-store',
      },
    })
  } catch {
    return Response.json({ code: 502, msg: '无法连接到法智通网关，请检查服务和网络' }, { status: 502 })
  }
}

function createHandler(roots, gateway, fetchFile, send = fetch) {
  return async request => {
    const url = new URL(request.url)
    const { host, pathname } = url
    if (url.protocol !== 'fzt:' || url.username || url.password || !Object.hasOwn(roots, host)) {
      return new Response(null, { status: 403 })
    }
    if (pathname === '/api' || pathname.startsWith('/api/')) {
      if (/[\\]|%2f|%5c/i.test(pathname) ||
          (request.initiatorOrigin !== undefined && request.initiatorOrigin !== 'fzt://' + host)) {
        return new Response(null, { status: 403 })
      }
      return proxyApi(request, gateway + pathname + url.search, send)
    }
    if (request.method !== 'GET') return new Response(null, { status: 405 })
    if (pathname === "/archive-scope") return Response.json(gateway)

    // Vite emits flat asset names. Never resolve renderer-supplied paths as
    // arbitrary files, including on Windows. History routes load the Vue shell.
    // The portal renderer also bundles one nested Tesseract language file.
    const asset = /^\/(?:assets\/)?[\w-][\w.-]*\.[\w]+$/.test(pathname) ||
      (host === 'portal' && pathname === '/ocr/chi_sim.traineddata.gz')
    if (!asset && (/^\/(?:assets|ocr)\//.test(pathname) || /[%\\:]/.test(pathname))) {
      return new Response(null, { status: 404 })
    }
    const file = asset ? pathname.slice(1) : 'index.html'
    try {
      return await fetchFile(pathToFileURL(path.join(roots[host], file)).href)
    } catch {
      return new Response(null, { status: 404 })
    }
  }
}

module.exports = { createHandler, gatewayOrigin, loopback }
