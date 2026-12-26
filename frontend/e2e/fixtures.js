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

export { test, expect, account, button, checkWidth, loginAdmin, register }
