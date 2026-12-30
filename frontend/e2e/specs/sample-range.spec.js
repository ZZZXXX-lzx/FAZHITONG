import { test, expect } from '@playwright/test'
import { readFileSync } from 'node:fs'
test.use({ serviceWorkers: 'block' })
test('第四批失败保留前三批，续读、两院对照和导出', async ({ page }, info) => {
  await page.setViewportSize({ width: 320, height: 790 })
  const seed = { id: 1, causeName: '测试案由', abstractText: '基准案' }
  const pages = []
  let fail = true
  let resume
  const hold = new Promise(resolve => { resume = resolve })
  await page.route('**/case/1', route => route.fulfill({ json: { code: 0, data: seed } }))
  await page.route('**/case/search?*', async route => {
    const n = Number(new URL(route.request().url()).searchParams.get('page'))
    pages.push(n)
    if (n === 2) await hold
    if (n === 4 && fail) {
      fail = false
      return route.abort()
    }
    const list = Array.from({ length: n === 4 ? 5 : 60 }, (_, i) => ({
      id: (n - 1) * 60 + i + 2, causeName: seed.causeName, abstractText: '对照案例' + i,
      courtName: i % 2 ? '乙地人民法院' : '甲地人民法院',
      focusPoints: i % 2 ? '对该请求不予支持。' : '对该请求应予支持。',
    }))
    return route.fulfill({ json: { code: 0, data: { total: 185, list } } })
  })
  await page.goto('/case-insights?id=1')
  await page.getByText('连续读取至末页').click()
  await page.getByText('停止连续读取').click()
  resume()
  await expect(page.getByText(/已读取 120 \/ 185/)).toBeVisible()
  await page.getByText('连续读取至末页').click()
  await expect(page.getByText(/已读取 180 \/ 185/)).toBeVisible()
  await page.locator('.insights [role=alert] button').click()
  await expect(page.getByText(/已读取 185 \/ 185/)).toBeVisible()
  expect(pages).toEqual([1, 2, 3, 4, 4])
  await page.getByPlaceholder('例如 劳动关系').fill('请求')
  await page.locator('.court-compare summary').click()
  await page.getByLabel('对照法院1').selectOption('甲地人民法院')
  await page.getByLabel('对照法院2').selectOption('乙地人民法院')
  await expect(page.getByText('待核措辞 · 应予支持 / 不予支持')).toBeVisible()
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByText('导出两院全部命中原句').click()])
  const text = readFileSync(await file.path(), 'utf8')
  expect(text.match(/要点原句 · /g)).toHaveLength(185)
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1)
  await page.getByPlaceholder('例如 劳动关系').fill('其他')
  await expect(page.getByLabel('对照法院1')).toHaveValue('')
})

test('浏览器关注展示具体变化，重复检查保留未读，已阅后不再误报', async ({ page }) => {
  const title = '测试法规'
  await page.addInitScript(title => {
    const stamp = JSON.stringify([[7, 1, '收录版本', '2024-07-01', '2024-01-01']])
    localStorage.setItem('fzt.lawWatch.v1', JSON.stringify([{ title, stamp }]))
  }, title)
  await page.route('**/regulation/timeline?*', route => route.fulfill({ json: {
    code: 0, data: [{ id: 7, title, revision: 1, status: '收录版本', sourceState: 'review',
      effectiveDate: '2024-08-01', publishDate: '2024-01-01' }],
  } }))
  await page.goto('/studio?tab=laws')
  const change = page.getByText(/施行日 2024-07-01 → 2024-08-01/)
  await expect(change).toBeVisible()
  await expect(page.getByText(/来源状态 未标注 → 待复核/)).toBeVisible()
  const refresh = page.getByRole('button', { name: '检查全部', exact: true })
  await refresh.click()
  await expect(refresh).toBeEnabled()
  await expect(change).toHaveCount(1)
  await page.getByRole('button', { name: '已阅', exact: true }).click()
  await refresh.click()
  await expect(refresh).toBeEnabled()
  await expect(change).toHaveCount(0)
})
