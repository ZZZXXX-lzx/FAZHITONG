import { test, expect } from '@playwright/test'
import { readFileSync } from 'node:fs'

for (const width of [1280, 320]) {
  test('按法条跨案由推荐、对照观点并批量选材 ' + width, async ({ page }, info) => {
    test.skip(process.env.FZT_TEST_LIBRARY !== '1', '需要导入随包案例')
    const errors = []
    page.on('pageerror', e => errors.push(e.message))
    await page.setViewportSize({ width, height: 850 })
    await page.goto('/cases?keyword=指导案例237号')
    await page.locator(width < 600 ? '.m-case-card' : '.case-title').filter({ hasText: /指导性?案例237号/ }).first().click()
    await page.getByText('案例深度分析与推荐').click()
    const ref = page.locator('.refs .bar').filter({ hasText: /劳动合同法》第(七|7)条/ }).first()
    await ref.getByText('按此条推荐').click()
    await expect(page.getByText(/法条筛选/)).toBeVisible()
    await page.getByPlaceholder('例如 劳动关系').fill('劳动关系')
    const list = page.locator('.insights article')
    await expect(list.first()).toContainText('要点原句')
    await expect(page.locator('.insights .pick input').first()).toBeVisible()
    await page.getByText('全选当前展示').click()
    const n = await list.locator('input:checked').count()
    expect(n).toBeGreaterThan(0)
    await page.getByText('批量加入检索报告', { exact: false }).click()
    await expect(page.getByText('全选当前展示')).toBeDisabled()
    await expect(page.locator('.report-entry').last()).toContainText('（' + n + '）')
    const [file] = await Promise.all([page.waitForEvent('download'), page.getByText('导出研究摘录').click()])
    expect(readFileSync(await file.path(), 'utf8')).toContain('要点原句 · ')
    await page.locator('.insights .refs').last().scrollIntoViewIfNeeded()
    await page.screenshot({ path: info.outputPath('analysis.png') })
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1)
    await page.getByText('恢复原样本').click()
    await page.locator('.report-entry').last().click()
    await expect(page.getByRole('dialog').locator('article')).toHaveCount(n)
    expect(errors).toEqual([])
  })
}

test.describe('核验故障恢复', () => {
  test.use({ serviceWorkers: 'block' })
  test('单份查询失败后继续查第二份并可重试', async ({ page }) => {
    test.skip(process.env.FZT_TEST_LIBRARY !== '1', '需要导入随包资料')
    await page.goto('/regulations?keyword=劳动合同法第七条&edition=recent')
    for (const [title, article] of [['劳动合同法','第七条'], ['公司法','第四十七条']]) {
      if (title === '公司法') {
        const input = page.getByPlaceholder(/法规、条号或机关/)
        await input.fill('公司法第47条')
        await input.press('Enter')
      }
      await page.locator('.law-card').filter({ hasText: '中华人民共和国' + title }).first().locator('.hit-item').first().click()
      await page.getByLabel('选取' + article, { exact: true }).check()
      await page.getByRole('button', {name: '加入检索报告', exact: true}).click()
      await page.keyboard.press('Escape')
    }
    await page.locator('.report-entry').click()
    const dialog = page.getByRole('dialog', { name: '检索报告' })
    await dialog.getByLabel('核对日期').fill('2025-01-01')
    await page.route('**/case/regulation/timeline?*', route => route.abort(), { times: 1 })
    await dialog.getByText('批量核验法规版本').click()
    await expect(dialog.getByText('当前日期已查询 1 / 2 份法规')).toBeVisible()
    await expect(dialog.locator('article').first()).toContainText('版本查询失败')
    await expect(dialog.locator('article').last()).toContainText('最近收录版公布日')
    await dialog.getByText('批量核验法规版本').click()
    await expect(dialog.getByText('当前日期已查询 2 / 2 份法规')).toBeVisible()
    await expect(dialog.locator('article').first()).not.toContainText('版本查询失败')
  })
})
