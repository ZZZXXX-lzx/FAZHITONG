import { test, expect } from '@playwright/test'
test.use({ serviceWorkers: 'block' })

test('保存三批，刷新后不重读中间批次，恢复对照与勾选，续读后拒接已变化的样本', async ({ page }) => {
  const calls = []
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  await page.setViewportSize({ width: 320, height: 790 })
  const seed = { id: 9, causeName: '案由测试', abstractText: '保存测试' }
  let shifted = false
  await page.route('**/case/9', route => route.fulfill({ json: { code: 0, data: seed } }))
  await page.route('**/case/search?*', route => {
    const n = Number(new URL(route.request().url()).searchParams.get('page'))
    calls.push(n)
    const list = Array.from({ length: n === 4 ? 3 : 60 }, (_, i) => ({
      id: n * 100 + i + (shifted && n === 3 ? 1 : 0), caseYear: 2025,
      courtName: i % 2 ? '乙地人民法院' : '甲地人民法院',
      abstractText: '案例' + i, focusPoints: '请求应当支持。', fullText: '无需保存的全文',
    }))
    return route.fulfill({ json: { code: 0, data: { total: 183, list } } })
  })
  const btn = name => page.getByRole('button', { name, exact: true })
  await page.goto('/case-insights?id=9')
  for (let i = 0; i < 2; i++) await btn('扩大样本（再读最多 60 篇）').click()
  await expect(page.getByText(/已读取 180 \/ 183/)).toBeVisible()
  await page.getByLabel('样本年份').selectOption('2025')
  await page.getByPlaceholder('例如 劳动关系').fill('请求')
  await page.locator('.court-compare summary').click()
  await page.getByLabel('对照法院1').selectOption('甲地人民法院')
  await page.getByLabel('对照法院2').selectOption('乙地人民法院')
  await page.locator('.pick input').first().check()
  await btn('保存研究进度').click()
  await expect(page.getByText(/已保存 180 篇/)).toBeVisible()
  await page.reload()
  await btn('恢复研究进度').click()
  await expect(page.getByText(/已恢复 180 篇.*勾选 1 篇/)).toBeVisible()
  await expect(page.getByLabel('样本年份')).toHaveValue('2025')
  await expect(page.getByLabel('对照法院2')).toBeVisible()
  await expect(page.getByLabel('对照法院2')).toHaveValue('乙地人民法院')
  await expect(page.locator('.pick input').first()).toBeChecked()
  expect(calls).toEqual([1,2,3,1,1,3])
  await btn('连续读取至末页').click()
  await expect(page.getByText(/已读取 183 \/ 183/)).toBeVisible()
  shifted = true
  await btn('恢复研究进度').click()
  await expect(page.getByText(/未恢复旧进度/)).toBeVisible()
  await expect(page.getByText(/已读取 183 \/ 183/)).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1)
  await page.goto('/cases')
  await expect(page.locator('.sessions')).toContainText('保存测试')
  page.once('dialog', d => d.accept())
  await btn('删除进度').click()
  await expect(page.locator('.sessions')).toHaveCount(0)
  expect(errors).toEqual([])
})
