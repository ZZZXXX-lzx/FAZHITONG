import { randomBytes, randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import {
  account,
  button,
  checkWidth,
  create,
  day,
  expect,
  interceptTest,
  register,
  snapshot,
  test,
} from '../fixtures.js'
import { portal } from '../playwright.config.js'

const board = '/studio?tab=board'
const panel = board + '&panel=handover'
const api = '/user/board'
const click = (locator, label) => button(locator, label).click()
const title = '核对签收材料'
const matter = '合同交付核验'
const reason = '核实原件后按新分工交接'
const review = (page) => page.locator('.handover.review')
const row = (page, text) => page.locator('.handover .access-row').filter({ hasText: text })
const mode = (page, name) => page.locator('.handover .metrics button').filter({ hasText: name }).click()
const preview = async (page) => {
  await click(page, '选择本页')
  await click(page, '核对清单')
  await expect(review(page)).toBeVisible()
}
async function confirm(page, name) {
  await expect(button(page, '确认' + name)).toBeDisabled()
  await review(page).locator('textarea').fill(reason)
  await review(page).getByRole('checkbox').check()
  await click(page, '确认' + name)
}
async function owner(page) {
  await page.goto('/register')
  await register(page)
  await expect(page).toHaveURL('/')
}
async function peer(page, label = '', duty = 'BOTH') {
  const name = account()
  const response = await page.request.post(portal + '/api/auth/register', {
    data: {
      account: name,
      nickname: name,
      userType: 'USER',
      password: randomBytes(16).toString('hex'),
    },
  })
  expect(response.status()).toBe(200)
  const { data } = await response.json()
  const person = { id: data.userId, account: name }
  async function call(url, body, status = 200) {
    const r = await page.request.fetch(portal + '/api' + api + url, {
      method: body === undefined ? 'GET' : 'POST',
      headers: { Authorization: 'Bearer ' + data.token },
      data: body,
    })
    expect(r.status()).toBe(status)
    return (await r.json()).data
  }
  let id
  if (label) {
    id = await create(page, api + '/members', { label, member: person, duty })
    await call('/members/' + id, { action: 'ACCEPT', revision: 1 })
  }
  return { person, call, id }
}
async function assign(page, handler, reviewer, fields = {}) {
  return create(page, api, {
    caseName: matter,
    title,
    brief: '仅在接收后查看',
    due: day(2),
    handler: handler?.person,
    reviewer: reviewer?.person,
    ...fields,
  })
}
async function file(page, task, revision = 1) {
  return create(page, api + '/' + task + '/materials', {
    revision,
    name: '签收记录',
    body: '限制查看的签收内容',
    audience: 'BOTH',
  })
}

interceptTest('离队经办人按案件核查权限，移交后断网可用原批次核对并导出回执', async ({ page }) => {
  await owner(page)
  const a = await peer(page, '原经办组', 'HANDLER'),
    r = await peer(page, '复核组'),
    next = await peer(page, '新经办组', 'HANDLER')
  const task = await assign(page, a, r)
  const mid = await file(page, task)
  await a.call('/' + task, { revision: 2, action: 'ACCEPT' })
  await a.call('/members/' + a.id, { revision: 2, action: 'LEAVE' })
  const queries = []
  page.on('request', (req) => {
    if (req.url().includes('/api/user/board/handover/'))
      queries.push([req.method(), decodeURIComponent(req.url())])
  })
  await page.goto(board)
  await click(page, '交接与权限')
  await expect(row(page, '原经办组')).toContainText('已退出')
  await expect(row(page, '原经办组')).toContainText('已开放 1')
  await expect(row(page, '复核组')).toContainText('待开放 1')
  await snapshot(page, 'handover-accounts')
  await mode(page, '需核查')
  await expect(row(page, '复核组')).toHaveCount(0)
  await page.getByLabel('查找协作账号').fill('原经办组')
  await click(page, '查找账号')
  await click(row(page, '原经办组'), '核查权限')
  await page.getByLabel('检索授权任务').fill(matter)
  await click(page, '检索')
  await expect(row(page, title)).toBeVisible()
  await mode(page, '转交未办任务')
  await expect(button(page, '选择本页')).toBeVisible()
  await snapshot(page, 'handover-tasks')
  await preview(page)
  const receiver = review(page).locator('select')
  await receiver.selectOption(String(next.person.id))
  await expect(receiver.locator('option')).toHaveCount(3)
  await expect(receiver).not.toContainText('复核组')
  await expect(review(page)).toContainText('收回 1 份材料授权')
  await snapshot(page, 'handover-check')
  const payloads = []
  await page.route('**/api/user/board/handover', async (route) => {
    payloads.push(route.request().postDataJSON())
    if (payloads.length === 1) {
      const response = await route.fetch()
      expect(response.status()).toBe(200)
      await route.abort()
    } else await route.continue()
  })
  await confirm(page, '转交未办任务')
  await expect(review(page).getByRole('alert')).toContainText('未收到明确结果')
  await expect(receiver).toBeDisabled()
  await click(page, '核对并重试原批次')
  await expect(page.locator('.receipts')).toContainText('已核对原回执')
  expect(payloads).toHaveLength(2)
  expect(payloads[1]).toEqual(payloads[0])
  expect(JSON.stringify(payloads)).not.toContain(title)
  expect(queries.length).toBeGreaterThan(3)
  expect(queries.every(([method, url]) => method === 'POST' && !url.includes('?'))).toBeTruthy()
  const download = page.waitForEvent('download')
  await click(page, '导出回执 CSV')
  const csv = await readFile(await (await download).path(), 'utf8')
  expect(csv).toContain('办理中,待接收')
  for (const word of [matter, title, reason, '经办组', '签收']) expect(csv).not.toContain(word)
  await a.call('/' + task, undefined, 404)
  const invite = await next.call('/' + task)
  expect(invite.brief).toBeUndefined()
  await next.call('/' + task, { revision: invite.revision, action: 'ACCEPT' })
  await next.call('/' + task + '/materials/' + mid + '/read', {}, 404)
  await click(page, '查看交接记录')
  await expect(page.locator('.receipts .entry')).toHaveCount(1)
  await click(page, '查看回执')
  await expect(page.locator('.receipts')).toContainText(reason)
  await snapshot(page, 'handover-receipt')
  await click(page, '返回权限清单')
  await expect(page.locator('.checklist')).toContainText('当前没有符合条件的任务')
  await click(page, '返回账号列表')
  await click(page, '重置')
  await expect(row(page, '新经办组')).toContainText('0 份授权')
})

test('窄屏从成员列表收回材料，保留另一分工权限，再单独关闭已办结访问', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 720 })
  await owner(page)
  const a = await peer(page, '原经办组'),
    r = await peer(page, '原复核组')
  const task = await assign(page, a, r)
  const mid = await file(page, task)
  const read = '/' + task + '/materials/' + mid + '/read'
  await a.call('/' + task, { revision: 2, action: 'ACCEPT' })
  await a.call('/' + task, { revision: 3, action: 'SUBMIT', note: '材料已提交' })
  await r.call('/' + task, { revision: 4, action: 'APPROVE', note: '材料已核实' })
  await a.call(read, {})
  await page.goto(board + '&panel=members')
  await click(page.locator('article.member').filter({ hasText: '原经办组' }), '交接与权限')
  await expect(row(page, title)).toContainText('已办结')
  await mode(page, '收回材料授权')
  await checkWidth(page)
  await preview(page)
  await checkWidth(page)
  await confirm(page, '收回材料授权')
  await expect(page.locator('.receipts')).toContainText('交接已完成')
  await checkWidth(page)
  await a.call(read, {}, 404)
  await r.call(read, {})
  expect((await a.call('/' + task)).brief).toBe('仅在接收后查看')
  await click(page, '返回权限清单')
  await mode(page, '关闭已办结访问')
  await preview(page)
  await expect(review(page)).toContainText('不能重新办理')
  await confirm(page, '关闭已办结访问')
  await expect(page.locator('.receipts')).toContainText('交接已完成')
  await a.call('/' + task, undefined, 404)
  await r.call(read, {})
  await click(page, '查看任务')
  await expect(page.locator('.task-detail')).toContainText('已关闭经办人的访问')
  await expect(button(page, '重新办理')).toHaveCount(0)
  for (const area of ['article','details']) {
    const options = page.locator('.grants ' + area + ' select option')
    await expect(options).toHaveText(['仅发起人', '复核人'])
  }
  await checkWidth(page)
  await page.goto(panel)
  await expect(row(page, '原复核组')).toBeVisible()
  await expect(row(page, '原经办组')).toHaveCount(0)
  await click(page, '交接记录')
  await expect(page.locator('.receipts article')).toHaveCount(2)
  await checkWidth(page)
})

test('工作量单案保留案件范围，跨页勾选30项，有冲突时全部保留并重新选择', async ({ page }) => {
  await owner(page)
  const a = await peer(page, '原经办组', 'HANDLER'),
    next = await peer(page, '新经办组', 'BOTH')
  const result = await create(page, api + '/batch', {
    requestId: randomUUID(),
    caseName: '采购履约争议',
    items: Array.from({ length: 30 }, (_, i) => ({
      title: '编号' + (i + 1) + ' 核对原件',
      handlerMember: a.id,
      due: day(-1),
    })),
  })
  const other = await assign(page, a, null, { caseName: '其他案件' })
  await page.goto(board + '&panel=workload')
  await click(page.locator('.matter').filter({ hasText: '采购履约争议' }), '单案统计')
  await click(page.locator('.person').filter({ hasText: '原经办组' }), '交接与权限')
  await expect(page.locator('.checklist .scope')).toContainText('采购履约争议')
  await expect(page.locator('.checklist .top')).toContainText('30 项任务')
  await mode(page, '转交未办任务')
  await click(page, '选择本页')
  await expect(page.locator('.selection')).toContainText('已选 20')
  await click(page, '下一页')
  await click(page, '选择本页')
  await expect(page.locator('.selection')).toContainText('已选 30')
  await click(page, '上一页')
  await expect(page.locator('.checklist input:checked')).toHaveCount(20)
  page.once('dialog', (d) => d.dismiss())
  await click(page, '清空选择')
  await expect(page.locator('.selection')).toContainText('已选 30')
  page.once('dialog', (d) => d.dismiss())
  await click(page, '返回看板')
  await expect(page.locator('.selection')).toContainText('已选 30')
  await click(page, '核对清单')
  await expect(review(page).locator('article')).toHaveCount(30)
  await review(page).locator('select').selectOption(String(next.person.id))
  await expect(review(page).locator('select')).not.toContainText('我本人')
  await a.call('/' + result.taskIds.at(-1), { action: 'ACCEPT', revision: 1 })
  await confirm(page, '转交未办任务')
  await expect(review(page).getByRole('alert')).toContainText('整批未更改')
  expect((await a.call('/' + result.taskIds[0])).revision).toBe(1)
  page.once('dialog', (d) => d.accept())
  await click(page, '刷新并重新选择')
  await click(page, '选择本页')
  await click(page, '下一页')
  await preview(page)
  await review(page).locator('select').selectOption(String(next.person.id))
  await confirm(page, '转交未办任务')
  await expect(page.locator('.receipts')).toContainText('共处理 30 项任务')
  await expect(page.locator('.receipts article')).toHaveCount(30)
  expect((await a.call('/' + other)).handlerId).toBe(a.person.id)
  await click(page, '返回权限清单')
  await expect(page.locator('.checklist')).toContainText('当前没有符合条件的任务')
  await click(page, '查看全部案件')
  await expect(row(page, title)).toBeVisible()
})

interceptTest('直达清单网络错误可恢复，选择案件、分工和空结果后在手机上由本人接手', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await owner(page)
  const a = await peer(page),
    r = await peer(page)
  const t = await assign(page, a, r)
  await assign(page, a, r, { caseName: '第二个案件', title: '履约材料' })
  const fail = (route) => route.fulfill({ status: 503, json: { msg: '读取暂时中断' } })
  await page.route('**/api/user/board/handover/people', fail, { times: 1 })
  await page.goto(panel)
  await expect(page.locator('.accounts [role=alert]')).toContainText('读取暂时中断')
  await click(page, '重试')
  await expect(page.locator('.accounts .access-row')).toHaveCount(2)
  await page.getByText('按案件筛选', { exact: true }).click()
  await click(page.locator('.accounts details .row').filter({ hasText: matter }), '选用此案')
  await expect(page.locator('.accounts .scope')).toContainText(matter)
  await page.route('**/api/user/board/handover/tasks', fail, { times: 1 })
  await click(row(page, '#' + a.person.id), '核查权限')
  await click(page, '重试')
  await expect(row(page, title)).toBeVisible()
  await expect(row(page, '履约材料')).toHaveCount(0)
  const role = page.getByLabel('协作分工')
  await role.selectOption('REVIEWER')
  await expect(page.locator('.checklist')).toContainText('当前没有符合条件的任务')
  await role.selectOption('HANDLER')
  await mode(page, '转交未办任务')
  await expect(row(page, title)).toBeVisible()
  await checkWidth(page)
  await row(page, title).scrollIntoViewIfNeeded()
  await snapshot(page, 'handover-selection-mobile')
  await preview(page)
  await review(page).locator('select').selectOption({ index: 1 })
  await expect(review(page).locator('select')).toContainText('我本人')
  await checkWidth(page)
  await review(page).locator('textarea').fill(reason)
  await review(page).getByRole('checkbox').check()
  await review(page).locator('textarea').scrollIntoViewIfNeeded()
  await snapshot(page, 'handover-confirm-mobile')
  await click(page, '确认转交未办任务')
  await expect(page.locator('.receipts')).toContainText('办理中')
  await a.call('/' + t, undefined, 404)
  await checkWidth(page)
  await page.goto(panel + '&member=' + a.person.id)
  await expect(row(page, '履约材料')).toBeVisible()
  await expect(row(page, title)).toHaveCount(0)
})
