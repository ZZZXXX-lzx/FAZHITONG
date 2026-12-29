import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { installPageLoading } from '../shared/navigation.js'
import { localPath, afterLogin } from '../shared/redirect.js'
import { publishWeb } from '../shared/build-web.mjs'
import { previewAssets } from '../shared/preview-assets.mjs'
import { knowledgeSearchState } from '../pc-portal/src/utils/searchQuery.js'

function navigation(load) {
  const notice = { value: null }
  let guard
  installPageLoading({ beforeEach(fn) { guard = fn } }, load, notice)
  return {
    notice, navigate: (fullPath, initial = false) => guard(
      { fullPath, name: 'Feedback', meta: { title: '意见反馈' } },
      { matched: initial ? [] : [{}] },
    ),
  }
}

test('路由模块延迟时提示加载，恢复后移除提示', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const request = Promise.withResolvers()
  const { navigate, notice } = navigation(() => request.promise)
  const pending = navigate('/feedback')
  t.mock.timers.tick(349)
  assert.equal(notice.value, null)
  t.mock.timers.tick(1)
  assert.deepEqual(notice.value, { title: '意见反馈', loading: true })
  request.resolve()
  await pending
  t.mock.timers.tick(500)
  assert.equal(notice.value, null)
})

test('模块加载失败取消跳转，区分首次访问和保留当前页面，成功时清除之前的错误', async t => {
  t.mock.method(console, 'warn', () => {})
  const url = '/feedback?via=mine#history'
  const { navigate, notice } = navigation(async to => {
    if (to.fullPath !== '/mine') throw Error('offline')
  })
  for (const initial of [true, false]) {
    assert.equal(await navigate(url, initial), false)
    assert.deepEqual(notice.value, { title: '意见反馈', href: url, initial })
  }
  await navigate('//outside.example', true)
  assert.equal(notice.value.href, '/')
  await navigate('/mine')
  assert.equal(notice.value, null)
})

test('连续导航时，旧请求的计时器与迟到的成功或失败都不能覆盖后一次结果', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  t.mock.method(console, 'warn', () => {})
  const first = Promise.withResolvers(), second = Promise.withResolvers()
  const { navigate, notice } = navigation(to => {
    if (to.fullPath === '/research') return first.promise
    if (to.fullPath === '/enterprise') return second.promise
    throw Error('unavailable')
  })
  const a = navigate('/research')
  t.mock.timers.tick(125)
  const b = navigate('/enterprise')
  t.mock.timers.tick(225)
  assert.equal(notice.value, null)
  await navigate('/feedback')
  second.reject(Error('late error'))
  first.resolve()
  await Promise.all([a, b])
  t.mock.timers.tick(1000)
  assert.deepEqual(notice.value, { title: '意见反馈', href: '/feedback', initial: false })
})

test('重新打开链接只接受站内路径，登录后不会跳回认证页', () => {
  assert.equal(localPath('/'), true)
  assert.equal(localPath('/research?tab=cases#saved'), true)
  for (const value of [null, 7, '', [], '//other.example', 'https://other.example', '/\\else', '/a\rb', '/a\nb']) {
    assert.equal(localPath(value), false)
  }
  for (const value of ['/LOGIN?x', '/register#form', '/login/', '/Register/']) {
    assert.equal(afterLogin(value, '/mine'), '/mine')
  }
  assert.equal(afterLogin('/login-help'), '/login-help')
})

test('知识库往返只保留有效搜索条件，拒绝数组和异常分类或页码', () => {
  assert.deepEqual(knowledgeSearchState({ sort: 'hot', categoryId: '3', page: '4', keyword: '  合同 ', other: 'secret' }), {
    filters: { keyword: '合同', categoryId: '3', sort: 'hot' },
    page: 4, query: { keyword: '合同', categoryId: '3', sort: 'hot', page: '4' },
  })
  for (const categoryId of ['0', '-2', ['3'], '1.2', '1e9', '9007199254740993']) {
    assert.deepEqual(knowledgeSearchState({ categoryId, sort: 'latest', page: 'NaN', keyword: ['a'] }).query, {})
  }
})

function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), 'fazhitong-publish-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const out = join(root, 'web')
  const make = (id, dir = join(root, 'stage-' + id)) => {
    mkdirSync(join(dir, 'assets'), { recursive: true })
    const name = 'assets/page-' + id.repeat(8) + '.js'
    writeFileSync(join(dir, name), id)
    writeFileSync(join(dir, 'assets/layout-8A_2-QzF.css'), 'layout')
    writeFileSync(join(dir, 'index.html'), '<script type="module" src="/' + name + '"></script>')
    writeFileSync(join(dir, 'sw.js'), 'version ' + id)
    return dir
  }
  const asset = id => existsSync(join(out, 'assets/page-' + id.repeat(8) + '.js'))
  const read = file => readFileSync(join(out, file), 'utf8')
  return { out, make, read, asset }
}

test('连续发布保留最近两次不同的历史资源，重复发布不挤掉老版本，非托管文件不删除', t => {
  const { out, make, read, asset } = fixture(t)
  make('a', out)
  writeFileSync(join(out, 'assets/custom.js'), 'untouched')
  writeFileSync(join(out, 'help.html'), 'manual')
  for (const id of ['b', 'c', 'c']) publishWeb(make(id), out)
  assert.deepEqual(['a', 'b', 'c'].map(asset), [true, true, true])
  assert.equal(JSON.parse(read('.web-releases.json')).length, 3)
  publishWeb(make('d'), out)
  assert.deepEqual(['a', 'b', 'c', 'd'].map(asset), [false, true, true, true])
  assert.match(read('index.html'), /page-dddddddd\.js/)
  assert.equal(read('sw.js'), 'version d')
  assert.equal(read('assets/layout-8A_2-QzF.css'), 'layout')
  assert.equal(read('assets/custom.js'), 'untouched')
  assert.equal(read('help.html'), 'manual')
})

test('空目录可以首次发布，缺入口、缺资源和损坏的发布历史不会改变原页面', t => {
  const { out, make, read, asset } = fixture(t)
  publishWeb(make('a'), out)
  const original = read('index.html')
  for (const name of ['assets', 'assets/page-bbbbbbbb.js', 'index.html']) {
    const stage = make('b')
    rmSync(join(stage, name), { recursive: true })
    assert.throws(() => publishWeb(stage, out))
    assert.equal(read('index.html'), original)
    assert.equal(asset('b'), false)
  }
  for (const unsafe of ['[', '{}', '[["../page-DDDDDDDD.js"]]', '[["assets/../../unrelated.js"]]']) {
    writeFileSync(join(out, '.web-releases.json'), unsafe)
    assert.throws(() => publishWeb(make('c'), out))
    assert.equal(read('index.html'), original)
    assert.equal(asset('a'), true)
    assert.equal(asset('c'), false)
  }
})

function previewRequest(method, originalUrl) {
  let middleware
  const install = previewAssets.configurePreviewServer({ middlewares: {
    use(fn) { middleware = fn },
  } })
  // Only install after Vite's static middleware has served existing files.
  assert.equal(middleware, undefined)
  install()
  const headers = {}
  const res = {
    setHeader(key, value) { headers[key] = value },
    end() { this.ended = true },
  }
  let passed = false
  middleware({ method, originalUrl, url: '/index.html' }, res, () => { passed = true })
  return { passed, status: res.statusCode, ended: res.ended, cache: headers['Cache-Control'] }
}

test('预览服务对缺失的脚本、样式和离线资源返回不可缓存的 404', () => {
  for (const url of [
    '/assets/Research-old.js?v=2', '/assets/Law.css', '/%61ssets/Feedback.js',
    '/sw.js', '/workbox-12345678.js', '/ocr/missing.gz', '/manifest.webmanifest',
  ]) {
    for (const method of ['GET', 'HEAD']) {
      assert.deepEqual(previewRequest(method, url), {
        passed: false, status: 404, ended: true, cache: 'no-store',
      })
    }
  }
})

test('预览服务不干扰页面直达、带资源名称的查询、接口和非读取请求', () => {
  for (const url of [
    '/', '/index.html', '/research?q=/assets/1.css', '/enterprise',
    '/feedback?note=1.js', '/system/feedback', '/api/asset/file.js', '/%E0',
  ]) {
    assert.equal(previewRequest('GET', url).passed, true)
  }
  assert.equal(previewRequest('POST', '/assets/1.js').passed, true)
})
