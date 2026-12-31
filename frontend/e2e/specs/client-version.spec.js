import { test, expect, loginAdmin, button } from '../fixtures.js'

test('管理员发布版本提示，门户可关闭，撤销后不再提醒', async ({page}) => {
  await loginAdmin(page, '/system/config')
  const version = page.getByPlaceholder('如 1.3.3，留空关闭提醒')
  const previous = await version.inputValue()
  async function save(value) {
    await version.fill(value)
    const pending = page.waitForResponse(r => r.url().endsWith('/api/user/system-config') && r.request().method() === 'PUT')
    await button(page, '保存配置').click()
    expect((await (await pending).json()).code).toBe(0)
    await expect(button(page, '保存配置')).toBeDisabled()
    await expect(version).toBeEnabled()
  }
  const portal = await page.context().newPage()
  try {
    await version.fill('1.3.bad')
    await button(page, '保存配置').click()
    await expect(page.getByText(/版本号请填写/)).toBeVisible()
    await save('1.3.10')
    await portal.goto('/')
    await expect(portal.locator('.version-note')).toContainText('1.3.10')
    await button(portal,'知道了').click()
    await expect(portal.locator('.version-note')).toHaveCount(0)
  } finally { await save(previous) }
  const config = portal.waitForResponse(r => r.url().endsWith('/api/user/system-config'))
  await portal.reload()
  expect((await (await config).json()).data.client_version).toBe(previous)
  await expect(portal.getByRole('link',{name:'案例检索'}).first()).toBeVisible()
  await expect(portal.locator('.version-note')).toHaveCount(0)
})
