import { readFile } from 'node:fs/promises'
import { test, interceptTest, expect, button, checkWidth, day, register, snapshot } from '../fixtures.js'
import { portal } from '../playwright.config.js'

const board = '/studio?tab=board'
const mobile = { width: 375, height: 812 }
const click = (page, name) => button(page, name).click()
const field = (page, label) => page.getByLabel(label, { exact: true })
const visible = (page, text) =>
  expect(page.locator('.team-board').getByText(text, { exact: true })).toBeVisible()
const note = (page) => field(page, '办理意见或变更原因')
async function join(page) {
  await page.goto('/register')
  const account = await register(page)
  await expect(page).toHaveURL('/')
  page.on('dialog', (dialog) => dialog.accept())
  const id = await page.evaluate(() => JSON.parse(localStorage.getItem('userInfo')).userId)
  return { id, account }
}
async function invite(page, person, label, duty) {
  await click(page, '邀请成员')
  await field(page, '成员编号').fill(String(person.id))
  await field(page, '成员登录账号').fill(person.account)
  await field(page, '成员备注').fill(label)
  await page.getByLabel('团队分工').selectOption(duty)
  await click(page, '发送邀请')
  await visible(page, '已发送邀请，等待对方确认。')
  await expect(page.locator('.member').filter({ hasText: label })).toContainText('待确认')
}
async function acceptFromInbox(page) {
  await page.goto('/notifications')
  await page
    .getByRole('article', { name: '收到团队邀请', exact: true })
    .first()
    .locator('button.body')
    .click()
  await page.getByRole('dialog').getByText('查看团队成员').click()
  await visible(page, '消息关联的成员记录')
  await expect(page.locator('.members')).not.toContainText('内部备注')
  await click(page, '接受邀请')
  await visible(page, '已加入')
  await checkWidth(page)
}
async function openTask(page, name) {
  await page.goto(board)
  await click(page.locator('.team-board article').filter({ hasText: name }), '查看任务')
  await visible(page, name)
}
async function logTime(page, value, text) {
  await page.locator('.time summary').click()
  await field(page, '耗时（分钟）').fill(String(value))
  await field(page, '工时说明').fill(text)
  await click(page, '登记本人工时')
  await expect(page.locator('.time article').filter({ hasText: text })).toBeVisible()
}

test('三方分派两项任务，逐条退回、答复、确认，按案件核对和导出工时', async ({ page, browser }) => {
  const agent = await browser.newPage({ baseURL: portal, viewport: mobile })
  const reviewer = await browser.newPage({ baseURL: portal })
  try {
    const [, a, r] = await Promise.all([join(page), join(agent), join(reviewer)])
    await page.goto(board)
    await click(page, '团队成员')
    await invite(page, a, '经办内部备注', 'HANDLER')
    await invite(page, r, '复核内部备注', 'REVIEWER')
    await Promise.all([acceptFromInbox(agent), acceptFromInbox(reviewer)])
    await click(page, '刷新成员')
    await expect(page.locator('.member .ACTIVE')).toHaveCount(2)
    await snapshot(page, 'member-list')
    await click(page, '返回看板')
    await click(page, '批量分派')
    await field(page, '团队案件名').fill('交付证据核对')
    await page.getByLabel('默认经办人').selectOption({ label: '经办内部备注 · #' + a.id })
    await page.getByLabel('默认复核人').selectOption({ label: '复核内部备注 · #' + r.id })
    await field(page, '默认期限').fill(day(2))
    await page.getByLabel('批量粘贴标题').fill('核验签收单\n整理回执原件')
    await click(page, '加入清单（2）')
    await expect(page.locator('.batch article')).toHaveCount(2)
    if (process.env.FZT_TEST_SCREENSHOTS === '1') {
      await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }))
    }
    await snapshot(page, 'team-batch')
    await click(page, '核对分派清单')
    await click(page, '确认提交 2 项')
    await expect(page.locator('.team-board .tasks article')).toHaveCount(2)
    await openTask(agent, '核验签收单')
    await click(agent, '接收任务')
    await visible(agent, '办理中')
    await logTime(agent, 40, '核对原件签收日期')
    await checkWidth(agent)
    await note(agent).fill('按清单核对完毕')
    await click(agent, '提交复核')
    await visible(agent, '待复核')
    await openTask(reviewer, '核验签收单')
    await expect(reviewer.locator('.task-detail')).not.toContainText('核对原件签收日期')
    await logTime(reviewer, 15, '审核送达链条')
    await note(reviewer).fill('补充两点')
    await reviewer.getByLabel(/逐条复核意见/).fill('核实签章\n附上签字页')
    await click(reviewer, '退回补查')
    await visible(reviewer, '已退回')
    await click(agent, '刷新看板')
    await visible(agent, '已退回')
    await note(agent).fill('现已补齐')
    await expect(button(agent, '提交复核')).toBeDisabled()
    await expect(agent.locator('.issues article')).toHaveCount(2)
    await snapshot(agent, 'issues-mobile')
    for (const item of ['核实签章', '附上签字页']) {
      const card = agent.locator('.issues article').filter({ hasText: item })
      await click(card, '答复意见')
      await field(agent, '逐条答复').fill('已' + item)
      await click(agent, '提交答复')
      await expect(card).toContainText('待确认')
    }
    await checkWidth(agent)
    await click(agent, '提交复核')
    await visible(agent, '待复核')
    await click(reviewer, '刷新看板')
    await visible(reviewer, '待复核')
    await note(reviewer).fill('复核完毕')
    await expect(button(reviewer, '复核通过')).toBeDisabled()
    for (const remaining of [1, 0]) {
      await button(reviewer, '确认该条').first().click()
      await click(reviewer, '确认意见已解决')
      await expect(reviewer.locator('.issues article')).toHaveCount(remaining)
    }
    await click(reviewer, '复核通过')
    await visible(reviewer, '已办结')
    await click(reviewer, '已确认 2')
    await expect(reviewer.locator('.issues article')).toHaveCount(2)
    await click(page, '工作量统计')
    await expect(page.locator('.metrics')).toContainText('55 分钟')
    await expect(page.locator('.metrics')).toContainText('待办任务1 项')
    await expect(page.locator('.person')).toHaveCount(2)
    await snapshot(page, 'workload')
    const download = page.waitForEvent('download')
    await click(page, '导出成员统计 CSV')
    const file = await download
    const csv = await readFile(await file.path(), 'utf8')
    expect(csv.split('\n').length).toBe(4)
    expect(csv).toContain(',40\r\n')
    expect(csv).toContain(',15\r\n')
    expect(csv).not.toMatch(/内部备注|核验签收单|交付证据核对|审核送达链条/)
    if (process.env.FZT_TEST_SCREENSHOTS === '1') await file.saveAs(test.info().outputPath('workload.csv'))
    await field(page, '工时起日').fill(day(1))
    await click(page, '应用日期')
    await expect(page.locator('.metrics')).toContainText('0 分钟')
    await click(page, '全部日期')
    await expect(page.locator('.metrics')).toContainText('55 分钟')
    await click(page.locator('.person').filter({ hasText: '经办内部备注' }), '查看待办')
    await expect(page.locator('.person-filter')).toContainText('经办内部备注')
    await expect(page.locator('.tasks article')).toHaveCount(1)
    await expect(page.locator('.tasks article')).toContainText('整理回执原件')
    await snapshot(page, 'person-todo')
    await field(page, '仅当前待办').uncheck()
    await expect(page.locator('.tasks article')).toHaveCount(2)
    await click(page, '清除成员筛选')
    await click(page, '工作量统计')
    await click(page, '统计全部案件')
    await click(page, '单案统计')
    await click(page, '查看案件')
    await expect(page.locator('.tasks article')).toHaveCount(2)
  } finally {
    await Promise.all([agent.close(), reviewer.close()])
  }
})

interceptTest('移动端按下批量分派后同步完成，按钮不移位且松开时仍打开面板', async ({ page }) => {
  await join(page)
  for (const width of [320, 375, 414]) {
    await page.setViewportSize({ ...mobile, width })
    let release
    const wait = new Promise((resolve) => (release = resolve))
    await page.route(
      '**/api/user/board/search',
      async (route) => {
        await wait
        await route.continue()
      },
      { times: 1 },
    )
    await page.goto(board)
    const control = button(page, '批量分派')
    await expect(page.locator('.sync-label')).toContainText('同步中')
    await control.scrollIntoViewIfNeeded()
    const before = await control.boundingBox()
    await page.mouse.move(before.x + before.width / 2, before.y + before.height / 2)
    await page.mouse.down()
    try {
      release()
      await expect(page.locator('.sync-label')).toContainText('最近同步')
      const after = await control.boundingBox()
      expect(Math.abs(before.y - after.y)).toBeLessThan(1)
      expect(Math.abs(before.x - after.x)).toBeLessThan(1)
    } finally {
      await page.mouse.up()
    }
    await expect(field(page, '团队案件名')).toBeVisible()
    await checkWidth(page)
  }
})

interceptTest('移动端批次成功后响应中断，原批次重试不重复创建，作废工时保留历史', async ({ page }) => {
  await page.setViewportSize(mobile)
  await join(page)
  await page.goto(board)
  await click(page, '批量分派')
  await field(page, '团队案件名').fill('批次重试核对')
  await page.getByLabel('批量粘贴标题').fill('任务甲\n任务乙')
  await click(page, '加入清单（2）')
  await checkWidth(page)
  await click(page, '核对分派清单')
  let firstKey
  await page.route(
    '**/api/user/board/batch',
    async (route) => {
      firstKey = route.request().postDataJSON().requestId
      const response = await route.fetch()
      expect(response.status()).toBe(200)
      await route.abort('failed')
    },
    { times: 1 },
  )
  await click(page, '确认提交 2 项')
  await expect(button(page, '返回修改')).toBeDisabled()
  const retry = page.waitForRequest('**/api/user/board/batch')
  await click(page, '按原批次重试')
  expect((await retry).postDataJSON().requestId).toEqual(firstKey)
  await expect(page.locator('.tasks article')).toHaveCount(2)
  await expect(page.locator('.banner')).toContainText('未重复创建')
  await click(page.locator('.tasks article').filter({ hasText: '任务甲' }), '查看任务')
  await logTime(page, 12, '误填用时')
  await click(page, '作废工时')
  await visible(page, '已作废')
  await expect(page.locator('.time summary')).toContainText('0 分钟')
  await click(page, '返回看板')
  await click(page, '工作量统计')
  await expect(page.locator('.metrics')).toContainText('0 分钟')
  await checkWidth(page)
  await snapshot(page, 'workload-mobile')
})

test('分工变更需重新同意，单项任务可以选择已确认成员，移除后不再可选', async ({ page, browser }) => {
  const peer = await browser.newPage({ baseURL: portal, viewport: mobile })
  try {
    const [, person] = await Promise.all([join(page), join(peer)])
    await page.goto(board)
    await click(page, '团队成员')
    await invite(page, person, '内部备注', 'HANDLER')
    await acceptFromInbox(peer)
    await click(page, '刷新成员')
    await expect(page.locator('.member .state')).toHaveText('已加入')
    await click(page, '编辑成员')
    await field(page, '成员备注').fill('签收复核')
    await page.getByLabel('团队分工').selectOption('REVIEWER')
    await click(page, '保存变更')
    await expect(page.locator('.member .state')).toHaveText('待确认')
    await click(peer, '刷新成员')
    await click(peer, '接受邀请')
    await visible(peer, '已加入')
    await click(page, '返回看板')
    await click(page, '新建任务')
    await field(page, '团队案件名').fill('单独复核')
    await field(page, '任务标题').fill('复核合同')
    await page.getByLabel('复核方式').selectOption({ label: '指定其他账号复核' })
    await page.getByLabel('复核人团队成员').selectOption({ label: '签收复核 · #' + person.id })
    await expect(field(page, '复核人登录账号')).toHaveCount(0)
    await click(page, '保存到账号')
    await visible(page, '办理中')
    await click(page, '返回看板')
    await click(page, '团队成员')
    await click(page, '移除成员')
    await visible(page, '已移除')
    await click(page, '查看关联任务')
    await expect(field(page, '仅当前待办')).not.toBeChecked()
    await expect(page.locator('.tasks article')).toHaveCount(1)
    await expect(page.locator('.tasks article')).toContainText('复核合同')
    await click(page, '清除成员筛选')
    await click(page, '批量分派')
    await expect(page.locator('.batch')).toContainText('当前还没有已确认的成员')
    await click(page, '返回看板')
    await expect(page.locator('.tasks article').filter({ hasText: '复核合同' })).toHaveCount(1)
  } finally {
    await peer.close()
  }
})

test('预览后成员退出，整批不提交且保留原清单，重选后仅创建一次', async ({ page, browser }) => {
  const agent = await browser.newPage({ baseURL: portal, viewport: mobile })
  try {
    const [, a] = await Promise.all([join(page), join(agent)])
    await page.goto(board + '&panel=members')
    await invite(page, a, '临时经办', 'HANDLER')
    await acceptFromInbox(agent)
    await click(page, '返回看板')
    await click(page, '批量分派')
    await field(page, '团队案件名').fill('分工已变更')
    const paste = page.getByLabel('批量粘贴标题')
    await paste.fill(Array.from({ length: 31 }, (_, i) => '标题' + i).join('\n'))
    await click(page, '加入清单（31）')
    await expect(page.locator('.import [role=alert]')).toContainText('最多 30 项')
    await expect(page.locator('.batch article')).toHaveCount(0)
    await paste.fill('保留第一项\n重新指定经办')
    await click(page, '加入清单（2）')
    await page
      .locator('.batch article')
      .last()
      .getByLabel('经办人')
      .selectOption({ label: '临时经办 · #' + a.id })
    await click(page, '核对分派清单')
    await click(agent, '退出团队')
    await visible(agent, '已退出')
    await click(page, '确认提交 2 项')
    await expect(page.locator('.batch [role=alert]')).toContainText('第 2 项分派失败，整批未提交')
    await expect(page.locator('.batch article').last()).toContainText('经办人不可用，请重选')
    await click(page, '返回修改')
    await expect(field(page, '任务标题 1')).toHaveValue('保留第一项')
    await expect(field(page, '任务标题 2')).toHaveValue('重新指定经办')
    await page.locator('.batch article').last().getByLabel('经办人').selectOption({ label: '本人经办' })
    await click(page, '核对分派清单')
    await click(page, '确认提交 2 项')
    await expect(page.locator('.tasks article')).toHaveCount(2)
    await click(page, '按任务看')
    await expect(page.locator('.tasks article')).toHaveCount(2)
  } finally {
    await agent.close()
  }
})
