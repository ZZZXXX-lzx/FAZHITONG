import { test, expect, button, checkWidth } from '../fixtures.js'
test('官方原文索引按发布批次展开已收录案例，未拆分的批次只提供原文', async ({ page }) => {
  test.skip(process.env.FZT_TEST_LIBRARY !== '1', '需要导入随包案例目录')
  await page.goto('/cases?view=links&feed=court')
  const region = page.getByRole('region', { name: '官方原文索引' })
  const first = region.locator('.index-results > ul > li').filter({ hasText: '查看站内案例' }).first()
  await expect(first.locator('a').first()).toHaveAttribute(
    'href',
    /^https:\/\/www\.court\.gov\.cn\/zixun\/xiangqing\/\d+\.html$/,
  )
  await button(first, '查看站内案例').click()
  const batch = region.locator('.batch .inner')
  await expect(batch.getByRole('status')).toHaveText(/本批已关联 \d+ 篇站内案例/)
  const entry = batch.getByRole('link').first()
  const url = await entry.getAttribute('href')
  expect(url).toMatch(/^\/case-insights\?id=\d+$/)
  const popup = page.waitForEvent('popup')
  await entry.click()
  const details = await popup
  await expect(details.locator('.insights h1')).toBeVisible()
  await details.close()
  if (process.env.FZT_TEST_SCREENSHOTS === '1') {
    await region
      .locator('.index-results > ul > li')
      .filter({ hasText: '收起站内案例' })
      .first()
      .screenshot({ path: test.info().outputPath('batch-open.png'), animations: 'disabled' })
  }
  await page.setViewportSize({ width: 375, height: 812 })
  await checkWidth(page)
  await button(region, '收起站内案例').click()
  await region.getByLabel('官方原文标题').fill('司法改革 案例选编')
  await button(region, '检索原文').click()
  const original = region.locator('.index-results > ul > li').filter({ hasText: '仅有原文' }).first()
  await expect(original).toBeVisible()
  await expect(original.getByRole('button')).toHaveCount(0)
  await expect(original.getByRole('link')).toHaveAttribute('rel', 'noopener noreferrer')
  await button(region, '清除筛选').click()
  await region.getByRole('button', { name: /^最高检指导性案例/ }).click()
  await expect(page).toHaveURL(/feed=procuratorial/)
  await expect(first.locator('a').first()).toHaveAttribute('href', /^https:\/\/www\.spp\.gov\.cn\//)
  await checkWidth(page)
})
