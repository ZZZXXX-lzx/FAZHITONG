const assert = require('node:assert/strict')
const { test } = require('node:test')
const path = require('node:path')
const { pathToFileURL } = require('node:url')
const { createHandler, gatewayOrigin, loopback } = require('../../frontend/pc-portal/electron/protocol.cjs')

const roots = { portal: path.resolve('portal'), admin: path.resolve('admin') }
const gateway = gatewayOrigin({})

test('桌面端仅接受有效的本机端口和 HTTPS 网关站点', () => {
  assert.equal(gateway, 'http://127.0.0.1:8080')
  assert.equal(gatewayOrigin({ GATEWAY_PORT: '19000' }), 'http://127.0.0.1:19000')
  assert.equal(gatewayOrigin({ FZT_GATEWAY_URL: 'https://example.org/' }), 'https://example.org')
  for (const port of ['x', '-1', '0', '65536', '123@other']) assert.throws(() => loopback(port))
  for (const url of ['http://example.org', 'https://abc@example.org', 'file:///etc', 'https://example.org/api']) {
    assert.throws(() => gatewayOrigin({ FZT_GATEWAY_URL: url }))
  }
})

test('两端的静态文件和历史路由分别指向各自的资源目录', async () => {
  const handler = createHandler(roots, gateway, file => new Response(file))
  for (const [address, file] of [
    ['fzt://portal/enterprise/contracts/5', 'portal/index.html'],
    ['fzt://admin/users?page=2', 'admin/index.html'],
    ['fzt://admin/assets/index-kF4.mjs?v=2', 'admin/assets/index-kF4.mjs'],
    ['fzt://portal/favicon.svg', 'portal/favicon.svg'],
  ]) {
    const result = await handler(new Request(address))
    assert.equal(await result.text(), pathToFileURL(path.resolve(file)).href)
  }
})

test('用户端从安装目录读取中文识别数据，文件缺失时不回退到首页', async () => {
  const target = 'fzt://portal/ocr/chi_sim.traineddata.gz?v=1'
  const file = pathToFileURL(path.join(roots.portal, 'ocr', 'chi_sim.traineddata.gz')).href
  const handler = createHandler(roots, gateway, url => new Response(url))
  assert.equal(await (await handler(new Request(target))).text(), file)
  const missing = createHandler(roots, gateway, () => { throw Error('missing') })
  assert.equal((await missing(new Request(target))).status, 404)
})

test('中文识别文件仅开放给用户端，拒绝其他目录或文件名', async () => {
  const reads = []
  const handler = createHandler(roots, gateway, url => reads.push(url))
  for (const address of [
    'fzt://admin/ocr/chi_sim.traineddata.gz', 'fzt://portal/ocr/unknown.gz',
    'fzt://portal/ocr/nested/file.js', 'fzt://portal/ocr/index.html',
  ]) {
    assert.equal((await handler(new Request(address))).status, 404)
  }
  assert.deepEqual(reads, [])
})

test('不读取未授权目录、其他协议、越界资源或跨站 API', async () => {
  const accesses = []
  const handler = createHandler(roots, gateway, file => accesses.push(file), url => accesses.push(url))
  for (const address of [
    'fzt://other/', 'fzt://constructor/', 'file:///etc', 'fzt://portal/assets/%2f..%2fsecret',
    'fzt://admin/assets/secrets/file.js', 'fzt://portal/api/..\\settings', 'fzt://portal/api/%2fetc',
  ]) {
    const result = await handler(new Request(address))
    assert.ok(result.status === 403 || result.status === 404)
  }
  const request = new Request('fzt://portal/api/profile')
  request.initiatorOrigin = 'fzt://admin'
  assert.equal((await handler(request)).status, 403)
  assert.deepEqual(accesses, [])
})

test('网关保留请求正文、查询参数、身份和业务错误状态，排除 Cookie', async () => {
  let sent
  const handler = createHandler(roots, gateway, null, (url, options) => {
    sent = new Request(url, options)
    return Response.json({ code: 409 }, { status: 409, headers: { 'Set-Cookie': 'x=1' } })
  })
  const request = new Request('fzt://portal/api/documents?mode=draft', {
    method: 'POST', headers: { authorization: 'Bearer sample', cookie: 'xyz=1' }, body: '初稿',
  })
  request.initiatorOrigin = 'fzt://portal'
  const response = await handler(request)
  assert.equal(sent.url, gateway + '/api/documents?mode=draft')
  assert.equal(sent.method, 'POST')
  assert.equal(sent.redirect, 'error')
  assert.equal(await sent.text(), '初稿')
  assert.equal(sent.headers.get('authorization'), 'Bearer sample')
  assert.equal(sent.headers.get('cookie'), null)
  assert.equal(response.headers.get('set-cookie'), null)
  assert.equal(response.headers.get('cache-control'), 'no-store')
  assert.equal(response.status, 409)
  assert.deepEqual(await response.json(), { code: 409 })
})

test('网关不可达时返回可识别的 502', async () => {
  const handler = createHandler(roots, gateway, null, () => { throw new Error('offline') })
  const response = await handler(new Request('fzt://admin/api/users'))
  assert.equal(response.status, 502)
  assert.equal((await response.json()).code, 502)
})
