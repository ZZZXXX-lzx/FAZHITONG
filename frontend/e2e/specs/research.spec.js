import { test, expect, button, checkWidth, snapshot } from '../fixtures.js'

test('检索按版本筛选并按条号对照不同年份的公司法', async ({ page }) => {
  await page.goto('/regulations?keyword=公司法第47条&titleOnly=true')
  const versions = page.locator('.law-card').filter({ hasText: '中华人民共和国公司法' })
  await expect(versions.first()).toContainText('2023-12-29')
  await button(page, '历史及效力变更').click()
  await expect(page).toHaveURL(/edition=history/)
  await expect(versions.first()).toContainText('历史版本')
  await button(page, '隐藏历史及效力变更').click()
  await expect(versions).toHaveCount(1)
  await versions.first().locator('.hit-item').click()
  await expect(page.locator('.article-item.highlight')).toContainText('第四十七条')
  await button(page, '版本对照').click()
  const dialog = page.getByRole('dialog', { name: '版本对照', exact: true })
  await expect(dialog.locator('.version-head')).toContainText('2023-12-29')
  await dialog.getByLabel('筛选对照条文').fill('47')
  await expect(dialog.locator('article')).toHaveCount(1)
  await expect(dialog.locator('article h4')).toContainText('第四十七条')
  await expect(dialog.locator('.after p')).toContainText('注册资本')
  await expect(dialog.locator('.before p')).not.toHaveText(await dialog.locator('.after p').innerText())
  await checkWidth(page)
  await snapshot(page, 'edition')
  await page.setViewportSize({ width: 360, height: 780 })
  await checkWidth(page)
  await snapshot(page, 'edition-mobile')
  await dialog.getByLabel('筛选对照条文').fill('8')
  await dialog.locator('.after .same-text').click()
  await expect(dialog.locator('article h4')).toContainText('第十条')
  await expect(dialog.locator('.before .same-text')).toContainText('第八条')
  await checkWidth(page)
})

test('从劳动合同法第七条检索引用案例并恢复条文位置', async ({ page }) => {
  await page.goto('/regulations?keyword=劳动合同法第七条&edition=recent')
  await page.locator('.hit-item').first().click()
  await button(page, '查找引用第七条的案例').click()
  await expect(page).toHaveURL(/\/cases\?.*lawArticle=/)
  await page.getByRole('button', { name: /^最高法指导性案例/ }).click()
  await expect(page.locator('.case-title').filter({ hasText: /指导性?案例237号/ }).first()).toBeVisible()
  await page.getByLabel('案例排序').selectOption('oldest')
  await expect(page).toHaveURL(/sort=oldest/)
  await expect(page.locator('.case-title').first()).toBeVisible()
  await snapshot(page, 'citing-cases')
  await page.getByRole('button', { name: /返回所查条文/ }).click()
  await expect(page).toHaveURL(/\/regulations\?.*edition=recent/)
  await expect(page.locator('.article-item.highlight')).toContainText('第七条')
})

test('手机上区分站内案例与法院原文，保持来源、年份与分页', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 744 })
  await page.goto('/cases?view=links&feed=ipc')
  const results = page.locator('.index-results li')
  const first = results.first()
  await expect(first.locator('a')).toHaveAttribute('href', /^https:\/\/ipc\.court\.gov\.cn\/zh-cn\/news\/view-\d+\.html$/)
  await expect(first.locator('a')).toHaveAttribute('rel', /noopener/)
  await page.locator('.index-results .btn-next').click()
  await expect(page).toHaveURL(/page=2/)
  await page.reload()
  await expect(page.locator('.index-options [aria-pressed=true]')).toContainText('最高法知产法庭')
  const year = await first.locator('time').getAttribute('datetime')
  await page.getByLabel('索引发布年份').fill(year.slice(0, 4))
  await button(page, '检索原文').click()
  await expect(page).not.toHaveURL(/page=2/)
  await expect(first.locator('time')).toContainText(year.slice(0, 4))
  await page.getByRole('button', { name: /^江苏法院网/ }).click()
  await expect(first.locator('a')).toHaveAttribute('href', /^https:\/\/www\.jsfy\.gov\.cn\/article\/\d+\.html$/)
  await checkWidth(page)
  await snapshot(page, 'court-index-mobile')
  await page.getByRole('button', { name: /^站内案例/ }).click()
  await expect(page.locator('.result-order')).toContainText(/共 \d+ 条结果/)
  await checkWidth(page)
})

test('地方性法规补回的六个末条均可从检索结果直达正文', async ({ page }) => {
  test.skip(process.env.FZT_TEST_LIBRARY !== '1', '需要导入随包资料')
  for (const [title, date, article] of [
    ['辽宁省法律援助条例', '2016-12-07', '第四十一条'],
    ['陕西省养老服务条例', '2022-12-01', '第八十三条'],
    ['南平市海绵城市建设管理条例', '2023-04-07', '第三十四条'],
    ['泉州市文化旅游发展促进条例', '2022-12-02', '第三十八条'],
    ['石嘴山市城市公园管理条例', '2022-11-07', '第三十一条'],
    ['陇南市养犬管理条例', '2022-10-08', '第四十八条'],
  ]) {
    await page.goto('/regulations?titleOnly=true&keyword=' + encodeURIComponent(title + article))
    const record = page.locator('.law-card').filter({ hasText: title }).filter({ hasText: date })
    await record.locator('.hit-item').filter({ hasText: article }).first().click()
    const target = page.locator('.article-item.highlight')
    await expect(target).toContainText(article)
    await expect(target).toContainText('施行')
    await checkWidth(page)
  }
})
