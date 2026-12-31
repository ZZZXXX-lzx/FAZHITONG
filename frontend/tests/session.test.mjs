import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import vm from 'node:vm'

// Run production store/interceptor modules with isolated browser and dependency
// boundaries. No server, installed npm packages, or real credentials are needed.
async function harness(app, initial = {}, perms = async () => [], current = async () => null) {
  const admin = app === 'admin'
  const storeName = admin ? 'admin' : 'user'
  const storage = new Map(Object.entries(initial))
  const messages = []
  const redirects = []
  const localStorage = {
    getItem: key => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, String(value)),
    removeItem: key => storage.delete(key),
  }
  const router = {
    currentRoute: { value: { path: '/' } },
    replace: path => { redirects.push(path); router.currentRoute.value.path = path },
  }
  const ref = value => ({ __ref: true, value })
  const computed = getter => ({ __ref: true, get value() { return getter() } })
  const defineStore = (id, setup) => {
    let store
    return () => store ??= new Proxy(setup(), {
      get: (target, key) => target[key]?.__ref ? target[key].value : target[key],
      set: (target, key, value) => {
        if (target[key]?.__ref) target[key].value = value
        else target[key] = value
        return true
      },
    })
  }
  let requestHandler, responseHandler, errorHandler
  const client = {
    interceptors: {
      request: { use: handler => { requestHandler = handler } },
      response: { use: (success, failure) => { responseHandler = success; errorHandler = failure } },
    },
  }
  const context = vm.createContext({ localStorage })
  const mocks = {
    vue: { ref, computed },
    pinia: { defineStore },
    '@/api': { userApi: { perms, current } },
    '@/router': { default: router },
    'element-plus': { ElMessage: { error: msg => messages.push(msg) } },
    axios: { default: { create: () => client, isCancel: error => !!error.__CANCEL__ } },
  }
  const cache = new Map()
  async function getModule(name) {
    if (cache.has(name)) return cache.get(name)
    let module
    if (mocks[name]) {
      const exports = mocks[name]
      module = new vm.SyntheticModule(Object.keys(exports), function () {
        for (const [key, value] of Object.entries(exports)) this.setExport(key, value)
      }, { context })
    } else {
      const relative = name === '@/utils/clients' ? 'src/utils/clients.js' : name === `@/store/${storeName}` ? `src/store/${storeName}.js` : 'src/api/request.js'
      const source = await readFile(new URL(`../${app}/${relative}`, import.meta.url), 'utf8')
      module = new vm.SourceTextModule(source, { context, identifier: name })
    }
    cache.set(name, module)
    await module.link(getModule)
    return module
  }
  const storeModule = await getModule(`@/store/${storeName}`)
  await storeModule.evaluate()
  const useStore = storeModule.namespace[admin ? 'useAdminStore' : 'useUserStore']
  const store = useStore()
  const requestModule = await getModule('request')
  await requestModule.evaluate()
  return {
    store, storage, messages, redirects, router,
    request: config => requestHandler(config),
    response: response => responseHandler(response),
    fail: error => errorHandler(error),
  }
}

function deferred() {
  let resolve, reject
  const promise = new Promise((yes, no) => { resolve = yes; reject = no })
  return { promise, resolve, reject }
}

function unauthorized(token) {
  return {
    response: { status: 401 },
    config: { headers: token ? { Authorization: `Bearer ${token}` } : {} },
  }
}

for (const app of ['admin', 'pc-portal']) {
  const tokenKey = app === 'admin' ? 'admin_token' : 'token'
  const infoKey = app === 'admin' ? 'admin_userInfo' : 'userInfo'
  const session = { [tokenKey]: 'old', [infoKey]: '{"userType":"ADMIN"}', permCodes: '["read"]' }

  test(`${app}: expired parallel requests clear reactive state and redirect once`, async () => {
    const h = await harness(app, session)
    assert.equal(h.store.isLoggedIn, true)
    await Promise.all([
      assert.rejects(h.fail(unauthorized('old'))),
      assert.rejects(h.fail(unauthorized('old'))),
    ])
    assert.equal(h.store.isLoggedIn, false)
    assert.equal(h.store.userInfo.userType, undefined)
    assert.equal(h.storage.has(tokenKey), false)
    assert.equal(h.storage.has(infoKey), false)
    if (app === 'pc-portal') assert.equal(h.storage.has('permCodes'), false)
    assert.deepEqual(h.redirects, ['/login'])
    // The login view presents a persistent notice once, without a transient overlay.
    assert.equal(h.store.sessionExpired, true)
    assert.deepEqual(h.messages, [])
    h.store.setUser({ token: 'new', userId: 2, userType: 'USER' })
    assert.equal(h.store.sessionExpired, false)
    h.store.logout()
    assert.equal(h.store.sessionExpired, false)
  })

  test(`${app}: a previous session's 401 cannot log out a new account`, async () => {
    const h = await harness(app, session)
    h.store.setUser({ token: 'new', userType: 'USER', userId: 2 })
    await assert.rejects(h.fail(unauthorized('old')))
    assert.equal(h.store.token, 'new')
    assert.equal(h.store.isLoggedIn, true)
    assert.equal(h.messages.length, 0)
    assert.deepEqual(h.redirects, [])
  })

  test(`${app}: anonymous 401 does not clear an active session`, async () => {
    const h = await harness(app, session)
    const error = unauthorized()
    error.response.data = { msg: 'Invalid credentials' }
    await assert.rejects(h.fail(error))
    assert.equal(h.store.token, 'old')
    assert.deepEqual(h.messages, ['Invalid credentials'])
    assert.deepEqual(h.redirects, [])
  })

  test(`${app}: cancelled requests do not show errors or log out`, async () => {
    const h = await harness(app, session)
    await assert.rejects(h.fail({ __CANCEL__: true }))
    assert.equal(h.store.isLoggedIn, true)
    assert.deepEqual(h.messages, [])
  })

  test(`${app}: corrupt and incorrectly shaped cached profiles are discarded`, async () => {
    for (const value of ['{broken', 'null', '[]', '"text"']) {
      const h = await harness(app, { [infoKey]: value, permCodes: '{}' })
      assert.equal(Object.keys(h.store.userInfo).length, 0)
      assert.equal(h.storage.has(infoKey), false)
      if (app === 'pc-portal') assert.equal(h.store.permCodes.length, 0)
    }
  })

  test(`${app}: request tokens, response data and server errors retain their contract`, async () => {
    const h = await harness(app, session)
    assert.equal(h.request({ headers: {} }).headers.Authorization, 'Bearer old')
    assert.equal(h.response({ data: { code: 0, data: 42 } }), 42)
    await assert.rejects(h.response({ data: { code: 400, msg: 'Validation failed' } }))
    await assert.rejects(h.fail({ response: { status: 500, data: { msg: 'Server failed' } } }))
    assert.deepEqual(h.messages, ['Validation failed', 'Server failed'])
  })
}

test('permissions: concurrent loads share one request', async () => {
  const pending = deferred()
  let calls = 0
  const h = await harness('pc-portal', { token: 'old' }, () => { calls++; return pending.promise })
  const first = h.store.loadPerms()
  const second = h.store.loadPerms()
  assert.equal(calls, 1)
  pending.resolve(['read'])
  await Promise.all([first, second])
  assert.equal(h.storage.get('permCodes'), '["read"]')
})

test('permissions: a late response cannot restore permissions after logout', async () => {
  const pending = deferred()
  const h = await harness('pc-portal', { token: 'old' }, () => pending.promise)
  const loading = h.store.loadPerms()
  h.store.logout()
  pending.resolve(['admin'])
  await loading
  assert.equal(h.store.permCodes.length, 0)
  assert.equal(h.storage.has('permCodes'), false)
})

test('permissions: old account response cannot overwrite the new account', async () => {
  const old = deferred()
  const next = deferred()
  let calls = 0
  const h = await harness('pc-portal', { token: 'old', permCodes: '["admin"]' },
    () => ++calls === 1 ? old.promise : next.promise)
  const loading = h.store.loadPerms()
  h.store.setUser({ token: 'new', userType: 'USER' })
  assert.equal(h.store.permCodes.length, 0)
  const newLoading = h.store.loadPerms()
  next.resolve(['read'])
  await newLoading
  old.resolve(['admin'])
  await loading
  assert.equal(h.storage.get('permCodes'), '["read"]')
  assert.equal(calls, 2)
})

test('permissions: failed requests can be retried', async () => {
  let calls = 0
  const h = await harness('pc-portal', { token: 'old' }, async () => {
    if (++calls === 1) throw new Error('offline')
    return ['read']
  })
  await h.store.loadPerms()
  await h.store.loadPerms()
  assert.equal(calls, 2)
  assert.equal(h.storage.get('permCodes'), '["read"]')
})

test('another tab switching accounts blocks stale writes and preserves the newer session', async () => {
  const perms = deferred()
  const h = await harness('pc-portal', { token: 'old' }, () => perms.promise)
  const pending = h.store.loadPerms()
  h.storage.set('userInfo', '{"userId":12}')
  h.storage.set('token', 'new')
  h.storage.set('permCodes', '["new.permissions"]')
  await assert.rejects(h.request({ headers: {}, method: 'post' }), /登录账号已变更/)
  await assert.rejects(h.fail(unauthorized('old')))
  perms.resolve(['old.permissions'])
  await pending
  h.store.logout()
  assert.equal(h.storage.get('token'), 'new')
  assert.equal(h.storage.get('userInfo'), '{"userId":12}')
  assert.equal(h.storage.get('permCodes'), '["new.permissions"]')
  assert.deepEqual(h.redirects, [])
})

test('an admin approval opened before a tab switch cannot use the new administrator identity', async () => {
  const h = await harness('admin', { admin_token: 'old' })
  h.storage.set('admin_token', 'new')
  h.storage.set('admin_userInfo', '{"userId":33}')
  await assert.rejects(h.request({ headers: {}, method: 'post' }), /登录账号已变更/)
  await assert.rejects(h.fail(unauthorized('old')))
  h.store.logout()
  assert.equal(h.storage.get('admin_token'), 'new')
  assert.equal(h.storage.get('admin_userInfo'), '{"userId":33}')
  assert.deepEqual(h.redirects, [])
})

test('missing profile recovery shares a request, persists only display fields and leaves the token intact', async () => {
  const result = deferred()
  let calls = 0
  const h = await harness('pc-portal', { token: 'valid', userInfo: '{}' }, undefined,
    () => { calls++; return result.promise })
  const first = h.store.restoreProfile(), second = h.store.restoreProfile()
  assert.equal(calls, 1)
  const display = { userId: 15, nickname: '演示', userType: 'ENTERPRISE' }
  result.resolve({ ...display, ignored: true })
  assert.deepEqual(await Promise.all([first, second]), [true, true])
  assert.equal(await h.store.restoreProfile(), true)
  assert.equal(h.store.profileReady, true)
  assert.equal(h.storage.get('token'), 'valid')
  assert.deepEqual(JSON.parse(h.storage.get('userInfo')), display)
  assert.equal(calls, 1)
})

test('late profile replies cannot restore a logged-out profile or overwrite a changed account', async () => {
  for (const action of ['logout', 'login', 'switch-tab']) {
    const result = deferred()
    const h = await harness('pc-portal', { token: 'old' }, undefined, () => result.promise)
    const pending = h.store.restoreProfile()
    if (action === 'logout') h.store.logout()
    if (action === 'login') h.store.setUser({ token: 'new', userId: 80, userType: 'USER' })
    if (action === 'switch-tab') h.storage.set('token', 'new')
    result.resolve({ userId: 20, userType: 'ENTERPRISE' })
    assert.equal(await pending, false)
    assert.notEqual(h.store.userInfo.userId, 20)
    assert.equal(h.storage.get('token'), action === 'logout' ? undefined : 'new')
    assert.equal(h.storage.has('userInfo'), action === 'login')
  }
})

test('network interruption and invalid account data leave profile recovery retryable', async () => {
  const profiles = [null, { userId: -1, userType: 'USER' }, { userId: 2, userType: 'OTHER' },
    { userId: 2, userType: 'LAWYER' }]
  const h = await harness('pc-portal', { token: 'ok' }, undefined, async () => {
    const next = profiles.shift()
    if (!next) throw Error('offline')
    return next
  })
  for (let n = 0; n < 3; n++) {
    assert.equal(await h.store.restoreProfile(), false)
    assert.equal(h.store.profileReady, false)
    assert.equal(h.storage.get('token'), 'ok')
  }
  assert.equal(await h.store.restoreProfile(), true)
  assert.equal(h.store.profileReady, true)
})
