import { test, expect, button, checkWidth } from '../fixtures.js'

test('刷新裁判统计保留筛选，超出范围的页码自动归位', async ({ page }) => {
  await page.goto('/case-analytics?page=999999')
  const main = page.locator('main.analytics')
  await expect(main.locator('.total')).toContainText('每次查询核对资料变化')
  await expect(main.getByText('核对案例 · 第 1 页')).toBeVisible()
  await expect(page).not.toHaveURL(/page=999999/)
  const byYear = main.locator('.charts section').filter({ has: page.getByRole('heading', { name: '年份' }) })
  await byYear.locator('button.item').first().click()
  await expect(page).toHaveURL(/year=/)
  const filter = main.getByRole('button', { name: /^年份 ·/ })
  await expect(filter).toBeVisible()
  const value = await filter.innerText()
  const selected = new URL(page.url()).searchParams.get('year')
  await page.setViewportSize({ width: 375, height: 812 })
  const response = page.waitForResponse(
    (r) =>
      new URL(r.url()).pathname.endsWith('/case/analytics') &&
      new URL(r.url()).searchParams.get('year') === selected,
  )
  await button(main, '刷新统计').click()
  expect((await response).status()).toBe(200)
  await expect(filter).toHaveText(value)
  await expect(main.locator('article').first()).toBeVisible()
  await checkWidth(page)
  await button(main, '清空筛选').click()
  await expect(page).not.toHaveURL(/year=/)
  await expect(filter).toHaveCount(0)
})
