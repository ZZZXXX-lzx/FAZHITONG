import { randomBytes } from 'node:crypto'
import { test as base, expect } from '@playwright/test'
import { admin } from './playwright.config.js'

const account = () => 'web' + randomBytes(6).toString('hex')
const button = (target, name) => target.getByRole('button', { name, exact: true })
const adminPassword = process.env.FZT_TEST_ADMIN_PASSWORD || process.env.ADMIN_INITIAL_PASSWORD
const test = base.extend({
  page: async ({ page }, use) => {
    const errors = []
    page.context().on('weberror', event => errors.push(event.error().message))
    await use(page)
    expect(errors).toEqual([])
  },
})

// A service worker can bypass route() on WebKit and Firefox. Only tests
// injecting HTTP failures use this fixture. Normal browsing keeps the worker.
const interceptTest = test.extend({ serviceWorkers: 'block' })

test.beforeAll(() => {
  if (process.env.FZT_TEST_MODE !== 'isolated' || ['AI_API_KEY', 'DEEPSEEK_API_KEY', 'OPENAI_API_KEY'].some(key => process.env[key])) {
    throw Error('请关闭外部模型，在独立测试环境中设置 FZT_TEST_MODE=isolated')
  }
})

async function register(page, role = '个人', password = randomBytes(12).toString('hex')) {
  const name = account()
  await page.getByText(role, { exact: true }).click()
  for (const [key, value] of Object.entries({ account: name, nickname: name, password, confirm: password })) {
    await page.locator('input[name="' + key + '"]').fill(value)
  }
  await button(page, '注册并登录').click()
  return name
}

async function loginAdmin(page, route) {
  if (!adminPassword) throw Error('请设置隔离环境的 FZT_TEST_ADMIN_PASSWORD')
  await page.goto(admin + route)
  await page.locator('input[name=account]').fill('admin')
  await page.locator('input[name=password]').fill(adminPassword)
  await button(page, '登录').click()
  await expect(page).toHaveURL(admin + route)
}

async function checkWidth(page) {
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1)
}

function day(offset = 0) {
  return new Date(Date.now() + (8 + offset * 24) * 3600000).toISOString().slice(0, 10)
}

async function snapshot(page, name) {
  if (process.env.FZT_TEST_SCREENSHOTS === '1') {
    await expect(page.locator('.el-loading-mask:visible, .el-message:visible')).toHaveCount(0)
    await page.mouse.move(1, 1)
    await page.screenshot({ path: test.info().outputPath(name + '.png'), fullPage: !['checklist', 'agenda-editor', 'agenda-export', 'agenda-overlap'].includes(name) && !name.endsWith('-mobile'), animations: 'disabled' })
  }
}

// Seed records through the local gateway, using only the session created in this test.
async function create(page, path, data = {}, admin = false) {
  const key = admin ? 'admin_token' : 'token'
  const token = await page.evaluate(key => localStorage.getItem(key), key)
  const response = await page.request.post(new URL('/api' + path, page.url()).href, {
    headers: { Authorization: 'Bearer ' + token }, data,
  })
  expect(response.status()).toBe(200)
  const body = await response.json()
  expect(body.code).toBe(0)
  return body.data
}

async function signedContract(page, data) {
  const contract = await create(page, '/contract/enterprise', data)
  const action = '/contract/enterprise/' + contract.id + '/transition?revision=1&action='
  await create(page, action + 'SUBMIT')
  return create(page, action + 'SIGN&signerName=' + encodeURIComponent('示例签署人'))
}

export { test, interceptTest, expect, account, button, checkWidth, create, day, loginAdmin, register, signedContract, snapshot }
