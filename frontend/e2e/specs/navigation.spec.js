import { randomBytes } from 'node:crypto'
import { test, expect, button, checkWidth, create, loginAdmin, register } from '../fixtures.js'
import { admin } from '../playwright.config.js'

const heading = (page, name) => page.getByRole('main').getByRole('heading', { name, exact: true })
const entry = (page, name) => page.getByRole('menuitem', { name, exact: true })
const link = (scope, name) => scope.getByRole('link', { name, exact: true })
const destinations = [
  ['研究资料夹', '/research'], ['企业工作台', '/enterprise'], ['意见反馈', '/feedback'],
]

async function join(page, role = '企业', password) {
  await page.goto('/register?redirect=/mine')
  const name = await register(page, role, password)
  await expect(page).toHaveURL('/mine')
  await expect(button(page, '账户菜单')).toBeVisible()
  return name
}

async function open(page, name) {
  await button(page, '账户菜单').click()
  await entry(page, name).click()
  await expect(page.getByRole('menu')).toBeHidden()
}

test('账户菜单整行可点，打开真实工作区，支持重复点击、后退和前进', async ({ page }) => {
  await join(page)
  for (const [name, path] of [...destinations, ['我的日程', '/agenda']]) {
    await button(page, '账户菜单').click()
    const item = entry(page, name)
    await expect(item.locator('a')).toHaveAttribute('href', path)
    await expect.poll(() => item.evaluate(row => {
      const link = row.querySelector('a')
      return [row.clientWidth - link.clientWidth, row.clientHeight - link.clientHeight]
    })).toEqual([0, 0])
    await item.click({ position: { x: 5, y: 12 } })
    await expect(page).toHaveURL(path)
    await expect(heading(page, name)).toBeVisible()
    await expect(page.getByRole('menu')).toBeHidden()
    if (path === '/enterprise') {
      await open(page, name)
      await expect(page.getByText('当前已在企业工作台')).toBeVisible()
      await expect(button(page, '完善企业资料')).toBeVisible()
    }
  }
  await page.goBack()
  await expect(heading(page, '意见反馈')).toBeVisible()
  await page.goForward()
  await expect(heading(page, '我的日程')).toBeVisible()
  await open(page, '个人中心')
  await expect(page).toHaveURL('/mine')
  await open(page, '退出登录')
  await expect(link(page, '登录')).toBeVisible()
})

test.describe('手机入口', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 320, height: 740 } })

  test('320 像素手机点头像、我的和全部服务都能到达三个页面', async ({ page }) => {
    await join(page)
    for (const [name, path] of destinations) {
      await button(page, '账户菜单').tap()
      await entry(page, name).tap()
      await expect(page).toHaveURL(path)
      await expect(heading(page, name)).toBeVisible()
      await checkWidth(page)
      await link(page.getByRole('navigation', { name: '移动端导航' }), '我的').tap()
      await link(page.getByRole('main'), name).tap()
      await expect(heading(page, name)).toBeVisible()
      await link(page.getByRole('navigation', { name: '移动端导航' }), '服务').tap()
      await page.getByRole('main').locator('a[href="' + path + '"]').tap()
      await expect(heading(page, name)).toBeVisible()
    }
    for (const width of [365, 366, 390]) {
      await page.setViewportSize({ width, height: 760 })
      await page.goto('/enterprise')
      await expect(heading(page, '企业工作台')).toBeVisible()
      await expect(page.locator('header a[href="/enterprise"]')).toBeVisible({ visible: width > 365 })
      await checkWidth(page)
    }
  })

  test('律师工作台和案件工作台在窄屏不随顶栏快捷方式隐藏', async ({ page }) => {
    await join(page, '律师')
    const record = await create(page, '/consultation/case', { caseName: '导航回归测试', clientName: '示例公司' })
    await button(page, '账户菜单').tap()
    await expect(entry(page, '企业工作台')).toHaveCount(0)
    await entry(page, '律师工作台').tap()
    await expect(heading(page, '律师工作台')).toBeVisible()
    await page.goto('/lawyer/cases/' + record.id)
    await expect(page.getByRole('navigation', { name: '案件导航' })).toBeVisible()
    await expect(page.getByText(record.caseName, { exact: true }).first()).toBeVisible()
    await checkWidth(page)
  })
})

test('个人账号可使用键盘打开资料夹和反馈，菜单不展示其他角色的工作台', async ({ page }) => {
  await join(page, '个人')
  for (const name of ['研究资料夹', '意见反馈']) {
    await button(page, '账户菜单').press('Enter')
    await expect(entry(page, name)).toBeVisible()
    await expect(page.getByRole('menuitem', { name: /工作台/ })).toHaveCount(0)
    await entry(page, name).press('Enter')
    await expect(heading(page, name)).toBeVisible()
  }
  await button(page, '账户菜单').press('Enter')
  await entry(page, '个人中心').press('Escape')
  await expect(page.getByRole('menu')).toBeHidden()
  await expect(heading(page, '意见反馈')).toBeVisible()
})

test.describe('路由异常恢复', () => {
  // Exercise the real route loader in preview and in Vite's dev server.
  test.use({ serviceWorkers: 'block' })
  const resource = /\/FeedbackPage(?:-[\w-]+\.js|\.vue)(?:\?.*)?$/
  const failure = page => page.getByRole('alert', { name: '页面加载失败' })

  test('脚本失效保留当前页并提示，可关闭或重新打开，页面标题不误改', async ({ page }) => {
    await join(page)
    const oldTitle = await page.title()
    await page.route(resource, route => route.abort('failed'))
    await open(page, '意见反馈')
    await expect(failure(page)).toContainText('未能打开意见反馈')
    await expect(page).toHaveURL('/mine')
    await expect(page).toHaveTitle(oldTitle)
    await button(page, '留在当前页').click()
    await expect(failure(page)).toBeHidden()
    await open(page, '意见反馈')
    await expect(link(page, '重新打开')).toHaveAttribute('href', '/feedback')
    await page.unroute(resource)
    await link(page, '重新打开').click()
    await expect(heading(page, '意见反馈')).toBeVisible()
    await expect(failure(page)).toBeHidden()
  })

  test('首次访问链接失败时提供重试，保留查询参数、片段和登录态', async ({ page }) => {
    await join(page)
    const target = '/feedback?from=mine#history'
    await page.route(resource, route => route.abort('failed'))
    await page.goto(target)
    await expect(failure(page)).toBeVisible()
    await expect(link(page, '重新打开')).toHaveAttribute('href', target)
    await expect(link(page, '返回首页')).toBeVisible()
    await page.unroute(resource)
    await link(page, '重新打开').click()
    await expect(page).toHaveURL(target)
    await expect(button(page, '提交反馈')).toBeVisible()
  })

  test('账号过期后重新登录回到原页面，不丢查询参数', async ({ page }) => {
    const password = randomBytes(10).toString('hex')
    const name = await join(page, '企业', password)
    const path = '/feedback?from=mobile#history'
    await page.route('**/api/user/feedback/my?*', route => route.fulfill({ status: 401, json: { msg: '登录已过期' } }), { times: 1 })
    await page.goto(path)
    await expect(page).toHaveURL(url => url.pathname === '/login' && url.searchParams.get('redirect') === path)
    await expect(page.getByRole('alert').filter({ hasText: '登录已过期，请重新登录' })).toBeVisible()
    await page.locator('input[name=account]').fill(name)
    await page.locator('input[name=password]').fill(password)
    await button(page, '登录').click()
    await expect(page).toHaveURL(path)
    await expect(heading(page, '意见反馈')).toBeVisible()
  })

  test('管理端脚本失效可从侧栏目标恢复', async ({ page }) => {
    await loginAdmin(page, '/users')
    const asset = /\/FeedbackManage(?:-[\w-]+\.js|\.vue)(?:\?.*)?$/
    await page.route(asset, route => route.abort('failed'))
    await link(page, '反馈管理').click()
    await expect(failure(page)).toContainText('未能打开反馈管理')
    await expect(page).toHaveURL(admin + '/users')
    await page.unroute(asset)
    await link(page, '重新打开').click()
    await expect(page).toHaveURL(admin + '/system/feedback')
    await expect(heading(page, '反馈管理')).toBeVisible()
  })
})


test.describe('入口内的实际操作', () => {
  test.use({ serviceWorkers: 'block' })

  test('企业统计和研究资料请求失败时给出独立重试，不伪装成正常空结果', async ({ page }) => {
    await join(page)
    const unavailable = route => route.fulfill({ status: 503, json: { msg: '服务稍后恢复' } })
    await page.route('**/api/contract/enterprise/summary', unavailable, { times: 1 })
    await open(page, '企业工作台')
    await expect(page.getByText('企业统计加载失败')).toBeVisible()
    await expect(button(page, '完善企业资料')).toBeVisible()
    await button(page, '重新加载统计').click()
    await expect(page.getByText('合同总数', { exact: true })).toBeVisible()
    await page.route('**/api/case/research?*', unavailable, { times: 1 })
    await open(page, '研究资料夹')
    await button(page, '资料加载失败，点击重试').click()
    await expect(page.getByRole('link', { name: /进入法规库/ })).toBeVisible()
    await button(page, '检索案例').click()
    await expect(page).toHaveURL('/cases')
  })

  test('反馈在网络失败时能重试，阻止空格和重复提交，第二页提交后回到新记录', async ({ page }) => {
    await join(page)
    await page.setViewportSize({ width: 320, height: 740 })
    await page.route('**/api/user/feedback/my?*', route => route.fulfill({ status: 503, json: { msg: '临时中断' } }), { times: 1 })
    await open(page, '意见反馈')
    await expect(page.getByText('反馈记录加载失败')).toBeVisible()
    await expect(page.getByText('暂无反馈记录')).toHaveCount(0)
    await button(page, '重新加载').click()
    await expect(page.getByText('暂无反馈记录')).toBeVisible()
    for (let n = 0; n < 11; n++) await create(page, '/user/feedback', { title: '早期记录' + n, content: '分页测试' })
    await button(page, '刷新记录').click()
    await page.locator('.el-pagination .btn-next').click()
    await expect(page.locator('.feedback-item')).toHaveCount(1)
    const title = page.getByPlaceholder('请简要描述问题或建议')
    const text = page.getByPlaceholder('请详细描述您的反馈内容')
    await expect(title).toHaveAttribute('maxlength', '256')
    await expect(text).toHaveAttribute('maxlength', '15000')
    const submit = button(page, '提交反馈')
    await page.locator('.el-select__wrapper').click()
    await page.getByRole('option', { name: '功能建议' }).click()
    let submissions = 0
    await page.route('**/api/user/feedback', async route => {
      submissions++
      if (submissions === 1) return route.fulfill({ status: 503, json: { msg: '本次提交未成功' } })
      await route.continue()
    })
    await title.fill('  ')
    await title.press('Tab')
    await expect(text).toBeFocused()
    await expect(page.getByText('请输入标题', { exact: true })).toBeVisible()
    await text.fill('  ')
    await submit.click()
    await expect(page.getByText('请输入标题', { exact: true })).toBeVisible()
    expect(submissions).toBe(0)
    const label = '导航问题回归' + 'x'.repeat(160)
    await title.fill(' ' + label + ' ')
    await text.fill('下一页提交\n应回到第一页')
    await submit.click()
    await expect(page.getByText('本次提交未成功')).toHaveCount(1)
    await expect(title).toHaveValue(' ' + label + ' ')
    await submit.dblclick()
    await expect(page.locator('.feedback-title').first()).toHaveText(label)
    await expect(heading(page, '我的反馈')).toBeFocused()
    await expect(page.locator('.feedback-title').first()).toBeInViewport()
    await expect(title).toHaveValue('')
    await expect(page.locator('.feedback-item')).toHaveCount(10)
    expect(submissions).toBe(2)
    await checkWidth(page)
  })

  test('从消息精确打开旧反馈和回复，返回全部记录，切换账号后不能再看原内容', async ({ page, context }) => {
    await join(page)
    const entry = await create(page, '/user/feedback', {
      title: '之前提交的意见', type: 'SUGGESTION', content: '移动端能否查看较早的回复？',
    })
    for (let n = 0; n < 11; n++) {
      await create(page, '/user/feedback', { title: '后续反馈' + n, content: '公开测试内容' })
    }
    const manager = await context.newPage()
    await loginAdmin(manager, '/system/feedback')
    const reply = '现在可以通过消息直达这条反馈。'
    await create(manager, '/user/feedback/' + entry.id + '/reply', { reply }, true)
    await manager.close()
    await page.setViewportSize({ width: 320, height: 740 })
    await page.goto('/notifications')
    await button(page.getByRole('article', { name: '平台已回复你的反馈', exact: true }), '查看详情').click()
    const detail = page.getByRole('dialog')
    await link(detail, '意见反馈').click()
    const target = '/feedback?record=' + entry.id + '#history'
    await expect(page).toHaveURL(target)
    await expect(page.locator('.feedback-item')).toHaveCount(1)
    await expect(page.getByText(reply, { exact: true })).toBeInViewport()
    await expect(heading(page, '我的反馈')).toBeFocused()
    await page.reload()
    await expect(page.getByText(reply, { exact: true })).toBeVisible()
    await link(page, '查看全部反馈').click()
    await expect(page.locator('.feedback-item')).toHaveCount(10)
    await expect(page.getByText(reply, { exact: true })).toHaveCount(0)
    await button(page, '查看反馈记录 ↓').click()
    await expect(heading(page, '我的反馈')).toBeFocused()
    await checkWidth(page)
    await open(page, '退出登录')
    await expect(link(page, '登录')).toBeVisible()
    await join(page, '个人')
    await page.goto(target)
    await expect(page.getByText('无法打开该条反馈', { exact: false })).toBeVisible()
    await expect(page.getByText(reply, { exact: true })).toHaveCount(0)
    await link(page, '查看全部反馈').click()
    await expect(page.getByText('暂无反馈记录')).toBeVisible()
  })

  test('从企业账户菜单提意见，管理端回复，企业刷新后查到对应内容', async ({ page, context }) => {
    await join(page)
    await open(page, '意见反馈')
    const title = '导航体验' + randomBytes(4).toString('hex')
    await page.locator('.el-select__wrapper').click()
    await page.getByRole('option', { name: '功能建议' }).click()
    await page.getByPlaceholder('请简要描述问题或建议').fill(title)
    const detail = '希望断网时能继续查看已填内容。' + '测试断网后再次打开页面。'.repeat(45) + '示例结束'
    await page.getByPlaceholder('请详细描述您的反馈内容').fill(detail)
    await button(page, '提交反馈').click()
    await expect(page.locator('.feedback-item').first()).toContainText('待处理')
    const manager = await context.newPage()
    await loginAdmin(manager, '/system/feedback?status=0')
    const row = manager.getByRole('row').filter({ hasText: title })
    await expect(row).toBeVisible()
    await manager.setViewportSize({ width: 320, height: 740 })
    await expect(manager.getByRole('table', { name: '意见反馈' })).toBeVisible()
    await row.getByText('查看全文').click()
    await expect(row.getByText(detail, { exact: true })).toBeVisible()
    await row.getByText('收起全文').click()
    await checkWidth(manager)
    await button(row, '回复').click()
    const dialog = manager.getByRole('dialog', { name: '回复反馈' })
    await expect(dialog.getByLabel('原反馈内容')).toHaveText(detail)
    await checkWidth(manager)
    await dialog.getByLabel('回复内容').fill('已补上网络恢复后的重试操作。')
    await button(dialog, '确认回复').click()
    await expect(dialog).toBeHidden()
    await expect(row).toHaveCount(0)
    await button(page, '刷新记录').click()
    const record = page.locator('.feedback-item').filter({ hasText: title })
    await expect(record).toContainText('已回复')
    await expect(record).toContainText('已补上网络恢复后的重试操作。')
    await manager.close()
  })
})

test.describe('账户资料恢复', () => {
  test.use({ serviceWorkers: 'block' })

  test('用户资料遗失、损坏或缺少身份信息时恢复本人菜单，保留目标位置', async ({ page }) => {
    await join(page)
    const current = await page.evaluate(() => JSON.parse(localStorage.getItem('userInfo')))
    let requests = 0
    page.on('request', req => { if (new URL(req.url()).pathname === '/api/user/me') requests++ })
    await page.setViewportSize({ width: 320, height: 740 })
    await page.goto('/research')
    await expect(page.getByRole('region', { name: '研究资料' })).toBeVisible()
    expect(requests).toBe(0)
    for (const [missing, path, name] of [[null, '/research', '研究资料夹'],
      ['{bad', '/enterprise', '企业工作台'], ['{}', '/feedback', '意见反馈']]) {
      await page.evaluate(value => {
        if (value == null) localStorage.removeItem('userInfo')
        else localStorage.setItem('userInfo', value)
      }, missing)
      await page.goto(path)
      await expect(heading(page, name)).toBeVisible()
      await expect(page).toHaveURL(path)
      await checkWidth(page)
      if (path === '/research') {
        await expect(page.getByRole('region', { name: '研究资料' })).toBeVisible()
        const input = page.getByPlaceholder('搜索标题或批注')
        await expect(input).toBeVisible()
        expect(await input.evaluate(el => el.clientWidth)).toBeGreaterThan(140)
      }
      await button(page, '账户菜单').click()
      await expect(entry(page, '企业工作台')).toBeVisible()
      expect(await page.evaluate(() => JSON.parse(localStorage.getItem('userInfo')))).toEqual(current)
    }
    expect(requests).toBe(3)
  })

  test('恢复账号时短暂断网可重试，成功后不要再登录', async ({ page }) => {
    await join(page)
    await page.evaluate(() => localStorage.removeItem('userInfo'))
    await page.route('**/api/user/me', route => route.fulfill({ status: 503, json: { msg: '服务繁忙' } }), { times: 1 })
    await page.goto('/enterprise')
    const notice = page.getByRole('alert', { name: '页面加载失败' })
    await expect(notice).toContainText('暂时无法确认当前账号')
    await expect(link(notice, '重新登录')).toHaveAttribute('href', /\/login\?redirect=/)
    await link(notice, '重新打开').click()
    await expect(heading(page, '企业工作台')).toBeVisible()
    await expect(notice).toHaveCount(0)
  })

  test('恢复账户时登录过期，重新登录回原始深链接', async ({ page }) => {
    const password = randomBytes(12).toString('hex')
    const name = await join(page, '企业', password)
    const target = '/feedback?from=profile#history'
    await page.evaluate(() => localStorage.removeItem('userInfo'))
    await page.route('**/api/user/me', route => route.fulfill({ status: 401, json: { msg: '登录过期' } }), { times: 1 })
    await page.goto(target)
    await expect(page.locator('input[name=account]')).toBeVisible()
    expect(new URL(page.url()).searchParams.get('redirect')).toBe(target)
    await page.locator('input[name=account]').fill(name)
    await page.locator('input[name=password]').fill(password)
    await button(page, '登录').click()
    await expect(page).toHaveURL(target)
    await expect(heading(page, '意见反馈')).toBeVisible()
  })

  test('首次打开页面时权限接口先返回登录过期，仍然保留原始目标地址', async ({ page }) => {
    await join(page)
    await page.route(/\/FeedbackPage(?:-[\w-]+\.js|\.vue)(?:\?.*)?$/, async route => {
      await new Promise(resolve => setTimeout(resolve, 350))
      await route.continue()
    })
    await page.route('**/api/user/role/perms', route => route.fulfill({ status: 401, json: { msg: '登录过期' } }), { times: 1 })
    const target = '/feedback?from=direct#history'
    await page.goto(target)
    await expect(page.locator('input[name=account]')).toBeVisible()
    expect(new URL(page.url()).searchParams.get('redirect')).toBe(target)
  })
})

test.describe('登录和注册', () => {
  test.use({ serviceWorkers: 'block' })

  test('游客直接打开三个入口时说明登录原因，并保留目标页', async ({ page }) => {
    for (const [, path] of destinations) {
      await page.goto(path)
      await expect(page.getByText('请先登录，随后会自动返回原页面。')).toBeVisible()
      await expect(page).toHaveURL(url => url.pathname === '/login' && url.searchParams.get('redirect') === path)
      await expect(page.getByText('登录已过期，请重新登录')).toHaveCount(0)
    }
    await join(page, '个人')
    await page.goto('/enterprise')
    await expect(page).toHaveURL('/')
    await expect(page.getByText('您没有权限访问该页面')).toBeVisible()
  })

  test('管理端会话过期时持续显示原因，保留反馈筛选条件', async ({ page }) => {
    await loginAdmin(page, '/users')
    const target = '/system/feedback?status=0'
    await page.route('**/api/user/feedback/list?*', route => route.fulfill({ status: 401, json: {} }), { times: 1 })
    await page.goto(admin + target)
    await expect(page.getByRole('alert').filter({ hasText: '登录已过期，请重新登录' })).toBeVisible()
    expect(new URL(page.url()).searchParams.get('redirect')).toBe(target)
    await loginAdmin(page, target)
    await expect(page.getByText('登录已过期，请重新登录')).toHaveCount(0)
  })

  test('门户登录、注册和后台登录在校验中只提交一次，失败时允许重试', async ({ page }) => {
    for (const url of ['/login', '/register', admin + '/login']) {
      await page.goto(url)
      const register = url === '/register'
      const submit = button(page, register ? '注册并登录' : '登录')
      await submit.click()
      await expect(page.getByText('请输入账号', { exact: true })).toBeVisible()
      const account = 'fzt' + randomBytes(6).toString('hex')
      const password = randomBytes(12).toString('hex')
      const values = { account, password, ...(register ? { nickname: account, confirm: password } : {}) }
      for (const [key, value] of Object.entries(values)) {
        await page.locator('input[name="' + key + '"]').fill(value)
      }
      const endpoint = '**/api/auth/' + (register ? 'register' : 'login')
      let attempts = 0
      await page.route(endpoint, route => {
        attempts++
        return route.fulfill({ status: 503, json: { msg: '模拟服务繁忙' } })
      })
      await page.locator('form').evaluate(form => {
        form.requestSubmit()
        form.requestSubmit()
      })
      await expect(page.getByText('模拟服务繁忙', { exact: true }).first()).toBeVisible()
      await expect(submit).toBeEnabled()
      expect(attempts).toBe(1)
      await submit.click()
      await expect.poll(() => attempts).toBe(2)
      await page.unroute(endpoint)
    }
  })
})
