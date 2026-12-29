import { randomBytes } from 'node:crypto'
import { test, expect, button, checkWidth, create, loginAdmin, register } from '../fixtures.js'
import { admin } from '../playwright.config.js'

test.use({ serviceWorkers: 'block' })

const offline = route => route.fulfill({ status: 503, json: { msg: '临时中断' } })
const narrow = { width: 320, height: 740 }

test('首次入口脚本加载失败时可重新加载当前网址', async ({ page }) => {
  const entry = /\/(?:assets\/index-[\w-]+\.js|src\/main\.js)(?:\?.*)?$/
  await page.route(entry, route => route.abort('failed'))
  await page.goto('/services?from=home')
  const retry = page.getByRole('link', { name: '重新加载' })
  await expect(retry).toBeVisible()
  await page.unroute(entry)
  await retry.click()
  await expect(page.getByRole('main')).toContainText('全部服务')
  await expect(page).toHaveURL('/services?from=home')
  await expect(retry).toHaveCount(0)
})

test('法律咨询在完整历史中按类型和状态筛选，翻页失败可继续，键盘能打开详情', async ({ page }) => {
  await page.goto('/register')
  await register(page)
  await expect(button(page, '账户菜单')).toBeVisible()
  const title = '第一页以外的咨询'
  await create(page, '/consultation', { title, question: '整理测试记录', type: 'AI' })
  for (let i = 1; i <= 11; i++) {
    await create(page, '/consultation', { title: '提问 ' + i, question: '归档测试', type: 'LAWYER' })
  }
  await page.goto('/consultation')
  const items = page.locator('.consult-item')
  await expect(items).toHaveCount(10)
  await expect(items.filter({ hasText: title })).toHaveCount(0)
  for (const label of ['AI咨询', '已回复']) {
    await button(page, label).press('Enter')
    await expect(button(page, label)).toHaveAttribute('aria-pressed', 'true')
    await expect(items).toHaveCount(1)
    await expect(items).toContainText(title)
    await expect(button(page, '加载更多')).toHaveCount(0)
  }
  await items.press('Enter')
  await expect(page.getByRole('dialog', { name: '咨询详情' })).toContainText('整理测试记录')
  await page.keyboard.press('Escape')
  await button(page, '待回复').click()
  await expect(items).toHaveCount(10)
  await page.route('**/api/consultation/my?*', offline, { times: 1 })
  await button(page, '加载更多').click()
  await expect(page.getByRole('alert')).toContainText('咨询记录加载失败')
  await expect(items).toHaveCount(10)
  await button(page, '重试').click()
  await expect(items).toHaveCount(11)
  await expect(button(page, '加载更多')).toHaveCount(0)
  await page.setViewportSize(narrow)
  await checkWidth(page)
  await button(page, '发起律师咨询').click()
  const dialog = page.getByRole('dialog', { name: '发起律师咨询' })
  await dialog.locator('input').fill('新问题')
  await dialog.locator('textarea').fill('测试资料请查收')
  await button(dialog, '提交').click()
  await expect(button(page, '律师咨询')).toHaveAttribute('aria-pressed', 'true')
  await expect(items.first()).toContainText('新问题')
  await checkWidth(page)
})

test('快速切换咨询分类时，最后到达的旧请求不会覆盖新结果', async ({ page }) => {
  await page.goto('/register?redirect=/consultation')
  await register(page)
  await expect(page.getByText('暂无咨询记录', { exact: true })).toBeVisible()
  let release
  const gate = new Promise(resolve => { release = resolve })
  const pending = page.waitForRequest(/\/consultation\/my\?.*type=AI/)
  await page.route(/\/consultation\/my\?.*type=AI/, async route => {
    await gate
    await route.fulfill({ json: { code: 0, data: { list: [{ id: 1, title: '旧结果', status: 1 }], total: 1 } } })
  })
  await button(page, 'AI咨询').click()
  await pending
  await button(page, '律师咨询').click()
  await expect(page.getByText('该分类下暂无咨询记录')).toBeVisible()
  const finished = page.waitForResponse(/\/consultation\/my\?.*type=AI/)
  release()
  await (await finished).finished()
  await expect(button(page, '律师咨询')).toHaveAttribute('aria-pressed', 'true')
  await expect(page.locator('.consult-item')).toHaveCount(0)
})

test('游客点击咨询登录入口后会返回咨询页', async ({ page }) => {
  await page.goto('/consultation')
  await page.getByRole('link', { name: /登录后发起律师咨询/ }).click()
  await expect(page).toHaveURL(/\/login\?redirect=(?:%2F|\/)consultation/)
})

test('工具卡片可键盘操作，四个计算器可刷新、计算、清空和后退', async ({ page }) => {
  await page.setViewportSize(narrow)
  await page.goto('/toolbox')
  for (const name of ['诉讼费计算器', '利息计算器', '工伤赔偿计算器', '个税计算器']) {
    await page.getByRole('link', { name: new RegExp(name) }).press('Enter')
    await expect(page.getByRole('heading', { name, exact: true })).toBeVisible()
    await expect(page).toHaveURL(/\/toolbox\?tool=/)
    await page.reload()
    await expect(page.getByRole('heading', { name, exact: true })).toBeVisible()
    await page.getByRole('spinbutton').first().fill('12345')
    await button(page, '计算').click()
    await expect(page.locator('.result-text')).toBeVisible()
    await checkWidth(page)
    await button(page, '清空').click()
    await expect(page.locator('.result-text')).toHaveCount(0)
    await page.goBack()
    await expect(page).toHaveURL('/toolbox')
  }
  for (const path of ['/litigation', '/due-diligence']) {
    await page.locator('main .tool-card[href="' + path + '"]').press('Enter')
    await expect(page).toHaveURL(path)
    await expect(page.getByRole('main')).not.toBeEmpty()
    await page.goBack()
  }
  await page.goto('/toolbox?tool=missing')
  await expect(page.locator('main .tool-card')).toHaveCount(6)
})

test('知识库翻页后新检索从第一页开始，打开文章、相邻文章和返回保留原筛选', async ({ page }) => {
  const manager = await page.context().newPage()
  const title = '知识库回归' + randomBytes(5).toString('hex')
  const existing = (await (await page.request.get('/api/case/knowledge/categories')).json()).data[0]
  const records = []
  try {
    await loginAdmin(manager, '/knowledge-manage')
    for (let i = 0; i < 14; i++) {
      records.push(await create(manager, '/case/knowledge/articles', {
        title: title + '-' + i, categoryId: existing.id, content: '正文 ' + i, summary: '摘要 ' + i,
      }, true))
    }
    await page.setViewportSize(narrow)
    await page.goto('/knowledge')
    const search = page.getByPlaceholder('搜索文章标题、关键词')
    const articles = page.locator('.article-link')
    await button(page, existing.name).click()
    await search.fill(title)
    await search.press('Enter')
    await expect(articles).toHaveCount(12)
    await page.locator('.btn-next').click()
    await expect(articles).toHaveCount(2)
    await expect(page).toHaveURL(/page=2/)
    await checkWidth(page)
    await search.fill(title + '-13')
    await search.press('Enter')
    await expect(articles).toHaveCount(1)
    await expect(articles).toContainText(title + '-13')
    await expect(page).not.toHaveURL(/page=2/)
    await search.fill(title)
    await search.press('Enter')
    await button(page, '最热').press('Enter')
    await expect(button(page, '最热')).toHaveAttribute('aria-pressed', 'true')
    await page.locator('.btn-next').click()
    await expect(articles).toHaveCount(2)
    const list = page.url()
    await articles.first().press('Enter')
    await expect(page.locator('.article-content')).toBeVisible()
    await expect(page.locator('.related-list a')).toHaveCount(3)
    const prev = page.locator('a[rel=prev]')
    await expect(prev).toBeVisible()
    const prevUrl = await prev.getAttribute('href')
    await prev.press('Enter')
    await expect(page).toHaveURL(prevUrl)
    await expect(page.locator('a[rel=next]')).toBeVisible()
    await checkWidth(page)
    await page.getByRole('link', { name: '返回知识库' }).click()
    await expect(page).toHaveURL(list)
    await expect(articles).toHaveCount(2)
    await expect(button(page, existing.name)).toHaveAttribute('aria-pressed', 'true')
    await expect(button(page, '最热')).toHaveAttribute('aria-pressed', 'true')
    await expect(search).toHaveValue(title)
    await page.reload()
    await expect(articles).toHaveCount(2)
    await expect(search).toHaveValue(title)
  } finally {
    for (const article of records) {
      await create(manager, '/case/knowledge/articles/' + article.id + '/status?status=0', {}, true)
    }
    await manager.close()
  }
})

test('知识库列表和详情区分临时失败、已下架，重试及返回正常', async ({ page }) => {
  await page.route('**/api/case/knowledge/articles?*', offline, { times: 1 })
  await page.route('**/api/case/knowledge/categories', offline, { times: 1 })
  await page.goto('/knowledge')
  const group = page.locator('.category-aside')
  await expect(group).toContainText('分类加载失败')
  await button(group, '重试').click()
  await expect(group.locator('button[aria-pressed]').nth(1)).toBeVisible()
  const list = page.locator('.article-list')
  await expect(list).toContainText('文章加载失败')
  await expect(page.getByText('暂无文章')).toHaveCount(0)
  await button(list, '重试').click()
  await page.route(/\/api\/case\/knowledge\/articles\/\d+$/, offline, { times: 1 })
  await page.locator('.article-link').first().click()
  await expect(page.getByRole('alert')).toContainText('文章加载失败')
  await expect(page.getByText('文章不存在或已下架')).toHaveCount(0)
  await button(page, '重试').click()
  await expect(page.locator('.article-content')).toBeVisible()
  await page.goto('/knowledge/99999999999')
  await expect(page.getByText('文章不存在或已下架')).toBeVisible()
  await page.getByRole('link', { name: '返回知识库' }).click()
  await expect(page.locator('.article-link').first()).toBeVisible()
})

test('管理端逐项打开导航，窄屏可展开、关闭及跳转', async ({ page }) => {
  const errors = []
  page.on('response', response => {
    const { pathname } = new URL(response.url())
    if (pathname.startsWith('/api/') && response.status() >= 400) errors.push([pathname, response.status()])
  })
  await loginAdmin(page, '/users')
  const nav = page.getByRole('navigation', { name: '管理导航' })
  const links = nav.locator('a')
  async function checkRecords() {
    const records = page.locator('main .records:visible').first()
    await expect(records).toHaveAttribute('aria-busy', 'false')
    await expect(records.locator('div[role="table"], [role="status"]').first()).toBeVisible()
    await expect(records.locator('.el-table')).toHaveCount(0)
    await checkWidth(page)
  }
  const urls = await links.evaluateAll(nodes => nodes.map(node => node.getAttribute('href')))
  expect(urls.length).toBeGreaterThanOrEqual(13)
  expect(new Set(urls).size).toBe(urls.length)
  for (const path of urls) {
    await nav.locator('a[href="' + path + '"]').click()
    await expect(page).toHaveURL(admin + path)
    await expect(page.getByRole('main')).toContainText(/\S/)
    await expect(page.locator('main .el-loading-mask:visible')).toHaveCount(0)
    await checkWidth(page)
    await page.setViewportSize(narrow)
    if (!['/', '/system/config'].includes(path)) await checkRecords()
    if (path === '/content') {
      for (const name of ['案例数据', '咨询管理', '文书模板']) {
        const tab = page.getByRole('tab', { name, exact: true })
        await tab.click()
        await expect(tab).toHaveAttribute('aria-selected', 'true')
        await checkRecords()
      }
    }
    await checkWidth(page)
    await page.setViewportSize({ width: 1280, height: 840 })
  }
  await page.setViewportSize(narrow)
  await button(page, '展开导航').click()
  await expect(nav).toBeVisible()
  await expect(nav.locator('a[aria-current="page"]')).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(nav).toBeHidden()
  await expect(button(page, '展开导航')).toBeFocused()
  await button(page, '展开导航').click()
  await expect(nav.locator('a[aria-current="page"]')).toBeFocused()
  await expect(page.locator('.container')).toHaveAttribute('inert')
  await page.setViewportSize({ width: 1280, height: 840 })
  // Wait for the desktop layout before rotating back. Browsers can coalesce resize events.
  await expect(page.locator('button[aria-controls="sidebar"]')).toHaveAttribute('aria-expanded', 'false')
  await expect(page.locator('.container')).not.toHaveAttribute('inert')
  await expect(page.getByRole('main')).toBeVisible()
  await page.setViewportSize(narrow)
  await expect(nav).toBeHidden()
  await button(page, '展开导航').click()
  await nav.getByRole('link', { name: '反馈管理' }).click()
  await expect(page).toHaveURL(admin + '/system/feedback')
  await expect(nav).toBeHidden()
  await checkWidth(page)
  expect(errors).toEqual([])
})

test.describe('台账窄屏操作', () => {
  test.use({ hasTouch: true })

  async function checkLedger(page, path, title, action = '编辑') {
    await page.goto(path)
    const row = page.getByRole('row').filter({ hasText: title })
    await expect(row).toBeVisible()
    await page.setViewportSize(narrow)
    await expect(page.locator('.el-table')).toHaveCount(0)
    const control = button(row, action)
    await expect(control).toBeVisible()
    await checkWidth(page)
    expect(await row.evaluate(el => [...el.querySelectorAll('a,button')].every(node => {
      const box = node.getBoundingClientRect()
      return box.width > 0 && box.left >= 0 && box.right <= innerWidth + 1
    }))).toBe(true)
    await control.tap()
    const dialog = page.getByRole('dialog')
    await expect(dialog).toBeVisible()
    await checkWidth(page)
    expect(await dialog.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1)
    await page.keyboard.press('Escape')
    await expect(dialog).toBeHidden()
    await page.setViewportSize({ width: 1280, height: 840 })
    await expect(page.locator('.el-table')).toBeVisible()
    await expect(row).toBeVisible()
  }

  test('律师案件、客户和团队成员的操作无需横向滚动', async ({ page }) => {
    await page.goto('/register')
    await register(page, '律师')
    await expect(page).toHaveURL('/lawyer/profile')
    const client = await create(page, '/consultation/client', { clientName: '示例单位客户', clientType: 'ENTERPRISE' })
    await create(page, '/consultation/case', {
      caseName: '仓储服务合同争议', clientId: client.id, clientName: client.clientName, caseType: '合同纠纷',
    })
    await create(page, '/consultation/team', { name: '示例团队成员', role: 'LAWYER', status: 'ACTIVE' })
    await checkLedger(page, '/lawyer/cases', '仓储服务合同争议')
    await checkLedger(page, '/lawyer/clients', '示例单位客户')
    await checkLedger(page, '/lawyer/team', '示例团队成员')
  })

  test('企业产权、投融资和审核事项可以直接触屏编辑或审核', async ({ page }) => {
    await page.goto('/register')
    await register(page, '企业')
    await expect(page).toHaveURL('/enterprise')
    await create(page, '/contract/ip', { name: '示例应用商标', ipType: 'TRADEMARK', status: 'GRANTED' })
    await create(page, '/contract/investment', {
      type: 'FINANCING', investor: '融资方示例股东', amount: 50, investDate: '2026-09-01T00:00:00', status: 'PLANNED',
    })
    await create(page, '/contract/legal-review', { title: '审批示例合同', status: 'PENDING' })
    await checkLedger(page, '/enterprise/ip', '示例应用商标')
    await checkLedger(page, '/enterprise/investment', '融资方示例股东')
    await checkLedger(page, '/enterprise/legal-review', '审批示例合同', '审核')
  })
})
