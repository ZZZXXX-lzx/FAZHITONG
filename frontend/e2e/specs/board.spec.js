import { createRequire } from 'node:module'
import { readFile } from 'node:fs/promises'
import { randomBytes } from 'node:crypto'
import {
  test,
  interceptTest,
  expect,
  button,
  checkWidth,
  create,
  day,
  register,
  snapshot,
} from '../fixtures.js'
import { portal } from '../playwright.config.js'

const mobile = { width: 375, height: 810 }
const board = '/studio?tab=board'
const click = (page, name) => button(page, name).click()
const title = (page, text) => page.locator('.team-board').getByText(text, { exact: true })
const field = (page, label) => page.getByLabel(label, { exact: true })
const note = (page) => field(page, '办理意见或变更原因')
const refresh = (page) => click(page, '刷新看板')
async function join(page, password) {
  await page.goto('/register')
  const account = await register(page, '个人', password)
  await expect(page).toHaveURL('/')
  page.on('dialog', (d) => d.accept())
  const id = await page.evaluate(() => JSON.parse(localStorage.getItem('userInfo')).userId)
  return { account, id }
}
async function login(page, account, password) {
  await page.goto('/login')
  await page.locator('input[name=account]').fill(account)
  await page.locator('input[name=password]').fill(password)
  await click(page, '登录')
  await expect(page).toHaveURL('/')
  page.on('dialog', (d) => d.accept())
}

test('三方账号通过消息接收、逐件授权、退回补查、复核与停止共享', async ({ page, browser }) => {
  const agent = await browser.newPage({ baseURL: portal, viewport: mobile }),
    reviewer = await browser.newPage({ baseURL: portal })
  try {
    const [, handler, second] = await Promise.all([join(page), join(agent), join(reviewer)])
    await page.goto('/regulations')
    await page.locator('.report-entry').click()
    await page.getByPlaceholder('法律检索报告').fill('签收单摘录')
    await page.locator('.report textarea').fill('首轮核对')
    await click(page, '保存为新版本')
    await expect(page.locator('.archive')).toContainText('已用 1/100')
    await page.locator('.report textarea').fill('模拟文字 仅供经办人查看 13800138000')
    await click(page, '保存为新版本')
    await expect(page.locator('.archive')).toContainText('已用 2/100')
    await page.goto(board)
    await click(page, '新建任务')
    await field(page, '团队案件名').fill('模拟交付案')
    await field(page, '任务标题').fill('核对签收记录')
    await field(page, '办理期限').fill(day(2))
    await field(page, '办理说明').fill('确认交付地点')
    await page.getByLabel('经办方式').selectOption({ label: '分派给其他账号' })
    await page.getByLabel('复核方式').selectOption({ label: '指定其他账号复核' })
    for (const [label, person] of [
      ['经办人', handler],
      ['复核人', second],
    ]) {
      await field(page, label + '编号').fill(String(person.id))
      await field(page, label + '登录账号').fill(person.account)
    }
    await click(page, '确认分派')
    await expect(title(page, '待接收')).toBeVisible()
    await page.getByText('添加材料文字', { exact: true }).click()
    await page.getByLabel('允许查看').selectOption('HANDLER')
    await page.getByText('从检索报告引入审阅材料').click()
    await page.getByLabel('目标报告版本').selectOption({ index: 1 })
    await click(page, '预览审阅材料')
    await click(page, '填入材料，暂不共享')
    await expect(page.getByLabel('允许查看')).toHaveValue('OWNER')
    await expect(field(page, '共享文字')).toHaveValue(/仅供经办人查看 .*手机/)
    await expect(field(page, '共享文字')).not.toHaveValue(/13800138000/)
    await page.getByLabel('引入内容').selectOption('diff')
    await page.getByLabel('原稿版本').selectOption({ index: 2 })
    await click(page, '生成差异清单')
    await click(page, '填入材料，暂不共享')
    await expect(field(page, '共享文字')).toHaveValue(/首轮核对/)
    await expect(field(page, '共享文字')).not.toHaveValue(/13800138000/)
    await page.getByLabel('允许查看').selectOption('HANDLER')
    await click(page, '保存材料')
    await expect(button(page, '停止共享')).toBeVisible()
    await agent.goto('/notifications')
    await agent
      .getByRole('article', { name: '有新的办案任务待接收', exact: true })
      .locator('button.body')
      .click()
    await agent.getByRole('dialog').getByText('查看办案任务').click()
    await expect(title(agent, '待接收')).toBeVisible()
    await expect(title(agent, '确认交付地点')).toHaveCount(0)
    await checkWidth(agent)
    await click(agent, '接收任务')
    await expect(title(agent, '办理中')).toBeVisible()
    await click(agent, '查看文字')
    await expect(agent.locator('.grants pre').filter({ hasText: '模拟文字 仅供经办人查看' })).toBeVisible()
    await checkWidth(agent)
    await snapshot(agent, 'task-detail-mobile')
    await refresh(page)
    await expect(title(page, '查看材料')).toBeVisible()
    await click(page, '停止共享')
    await expect(button(page, '停止共享')).toHaveCount(0)
    await refresh(agent)
    await expect(button(agent, '查看文字')).toHaveCount(0)
    await expect(agent.locator('.grants pre').filter({ hasText: '模拟文字 仅供经办人查看' })).toHaveCount(0)
    await note(agent).fill('待核实地址')
    await click(agent, '提交复核')
    await expect(title(agent, '待复核')).toBeVisible()
    await expect(button(agent, '复核通过')).toHaveCount(0)
    await reviewer.goto(board)
    await click(reviewer, '查看任务')
    await expect(title(reviewer, '待核实地址')).toBeVisible()
    await expect(button(reviewer, '查看文字')).toHaveCount(0)
    await note(reviewer).fill('请标注楼层')
    await click(reviewer, '退回补查')
    await expect(title(reviewer, '已退回')).toBeVisible()
    await refresh(agent)
    await expect(title(agent, '请标注楼层')).toBeVisible()
    await note(agent).fill('三楼')
    await click(agent, '提交复核')
    await expect(title(agent, '三楼')).toBeVisible()
    await refresh(reviewer)
    await expect(title(reviewer, '三楼')).toBeVisible()
    await note(reviewer).fill('已核对')
    await click(reviewer, '复核通过')
    await expect(title(reviewer, '已办结')).toBeVisible()
    await click(page, '返回看板')
    await expect(page.locator('.tasks .DONE')).toBeVisible()
    await snapshot(page, 'team-tasks')
    await click(page, '按案件看')
    await expect(title(page, '100%')).toBeVisible()
    await click(page, '查看案件')
    await page.getByText('案件操作记录', { exact: true }).click()
    await expect(title(page, '已核对')).toBeVisible()
    await click(page, '查看任务')
    await note(page).fill('模拟交付完毕')
    await click(page, '撤回任务')
    await expect(title(page, '已撤回')).toBeVisible()
    await refresh(agent)
    await expect(agent.getByText('任务或材料已撤回，或当前账号不可访问')).toBeVisible()
    await expect(title(agent, '确认交付地点')).toHaveCount(0)
  } finally {
    await agent.close()
    await reviewer.close()
  }
})

test('本地任务主动复制到账号，另一设备同步，冲突时保留草稿', async ({ page, browser }) => {
  const second = await browser.newPage({ baseURL: portal, viewport: mobile })
  const password = randomBytes(14).toString('hex')
  try {
    const { account } = await join(page, password)
    await login(second, account, password)
    await page.goto('/studio?tab=work')
    await field(page, '案件名称').fill('模拟项目 13800000000')
    await field(page, '事项').fill('补齐送货单')
    await field(page, '经办人').fill('本机记录人')
    await field(page, '期限').fill(day(-1))
    await click(page, '加入清单')
    await click(page, '进度与结案')
    await click(page, '复制到团队办案')
    await expect(field(page, '团队案件名')).toHaveValue('模拟项目 [手机]')
    await expect(field(page, '任务标题')).toHaveValue('补齐送货单')
    const outbound = page.waitForRequest((r) => r.url().endsWith('/api/user/board') && r.method() === 'POST')
    await click(page, '保存到账号')
    const payload = (await outbound).postDataJSON()
    expect(payload).toEqual({
      caseName: '模拟项目 [手机]',
      title: '补齐送货单',
      due: day(-1),
      brief: '',
      handler: null,
      reviewer: null,
    })
    await expect(title(page, '办理中')).toBeVisible()
    await second.goto(board)
    await click(second, '查看任务')
    await note(second).fill('第二台设备未提交的意见')
    await note(page).fill('第一台设备处理')
    await click(page, '记录进展')
    await expect(title(page, '第一台设备处理')).toBeVisible()
    await second.bringToFront()
    await second.evaluate(() => window.dispatchEvent(new Event('focus')))
    await expect(title(second, '第一台设备处理')).toBeVisible()
    await expect(note(second)).toHaveValue('第二台设备未提交的意见')
    await expect(button(second, '完成任务')).toBeDisabled()
    await click(second, '已核对新版本')
    await click(second, '完成任务')
    await expect(title(second, '已办结')).toBeVisible()
    await checkWidth(second)
    await refresh(page)
    await expect(title(page, '已办结')).toBeVisible()
    await click(page, '返回看板')
    await click(page, '按案件看')
    await click(page, '追加任务')
    await field(page, '任务标题').fill('第二件事项')
    await click(page, '保存到账号')
    await expect(title(page, '办理中')).toBeVisible()
    await click(page, '返回看板')
    await expect(title(page, '50%')).toBeVisible()
    await click(page, '进度与结案')
    await expect(button(page, '复制到团队办案')).toBeVisible()
  } finally {
    await second.close()
  }
})

test('个人档案只上传密文，另一设备可恢复，旧版不会覆盖更新', async ({ page, browser }) => {
  const second = await browser.newPage({ baseURL: portal, viewport: mobile })
  const password = randomBytes(14).toString('hex'),
    code = randomBytes(16).toString('hex')
  const key = (p) => field(p, '档案口令')
  try {
    const { account } = await join(page, password)
    await login(second, account, password)
    await page.goto('/studio?tab=export')
    await field(page, '案件名称').fill('模拟保密项目')
    await key(page).fill(code)
    const posted = page.waitForResponse(
      (r) => r.url().endsWith('/api/user/studio-archives') && r.request().method() === 'POST',
    )
    await click(page, '另存到账号')
    const saved = await posted
    expect(saved.status()).toBe(200)
    expect(saved.request().headers()['content-type']).toContain('application/octet-stream')
    const id = (await saved.json()).data
    const token = await page.evaluate(() => localStorage.getItem('token'))
    const stored = await page.request.get('/api/user/studio-archives/' + id, {
      headers: { Authorization: 'Bearer ' + token },
    })
    const data = Buffer.from((await stored.json()).data.payload, 'base64')
    expect(data.subarray(0, 4).toString()).toEqual('FZT1')
    expect(data.includes('模拟保密项目') || data.includes(code)).toBe(false)
    await expect(page.getByText(/已同步到个人档案/)).toBeVisible()
    await second.goto('/studio?tab=export')
    await key(second).fill('incorrect-pass')
    await click(second, '恢复到本页')
    await expect(second.getByText('口令错误或文件损坏')).toBeVisible()
    await key(second).fill(code)
    await click(second, '恢复到本页')
    await expect(field(second, '案件名称')).toHaveValue('模拟保密项目')
    await checkWidth(second)
    await field(second, '案件名称').fill('模拟保密项目更新')
    await key(second).fill(code)
    await click(second, '更新关联档案')
    await expect(second.getByText(/已同步到个人档案.*版本 2/)).toBeVisible()
    await field(page, '案件名称').fill('本机未保存的名称')
    await key(page).fill(code)
    await click(page, '更新关联档案')
    await expect(page.getByText(/档案已变化/)).toBeVisible()
    await expect(field(page, '案件名称')).toHaveValue('本机未保存的名称')
    await click(page, '刷新档案列表')
    await expect(page.getByText('其他设备已有更新')).toBeVisible()
    await click(page, '恢复到本页')
    await expect(field(page, '案件名称')).toHaveValue('模拟保密项目更新')
    await click(page, '删除账号副本')
    await expect(page.getByText('已删除账号副本。')).toBeVisible()
    await expect(button(page, '恢复到本页')).toHaveCount(0)
  } finally {
    await second.close()
  }
})

test('律师待办分派到已有团队案件，仅复制核对过的文字', async ({ page, browser }) => {
  const peer = await browser.newPage({ baseURL: portal, viewport: mobile })
  try {
    const person = await join(peer)
    await page.goto('/register')
    await register(page, '律师')
    await expect(page).toHaveURL('/lawyer/profile')
    page.on('dialog', (d) => d.accept())
    const task = await create(page, '/user/board', { caseName: '已有团队案件', title: '个人私有事项' })
    expect(task).toBeGreaterThan(0)
    const matter = await create(page, '/consultation/case', {
      caseName: '租赁案 13900000000',
      clientName: '原案当事人',
      description: '原案情况',
    })
    await create(page, '/consultation/tasks', {
      caseId: matter.id,
      title: '核实 13800000000 付款凭证',
      dueDate: day(4),
    })
    await page.setViewportSize(mobile)
    await page.goto('/lawyer')
    await click(page, '团队分派')
    const form = page.getByRole('dialog', { name: '分派律师待办' })
    await expect(field(form, '团队案件名')).toHaveValue('租赁案 [手机]')
    await expect(field(form, '任务标题')).toHaveValue('核实 [手机] 付款凭证')
    await expect(field(form, '办理期限')).toHaveValue(day(4))
    await form.getByText('追加到我发起的团队案件').click()
    await click(form, '选用此案')
    await checkWidth(page)
    await field(form, '经办人编号').fill(String(person.id))
    await field(form, '经办人登录账号').fill(person.account)
    await click(form, '确认分派')
    await expect(title(page, '待接收')).toBeVisible()
    await peer.goto(board)
    await expect(title(peer, '核实 [手机] 付款凭证')).toBeVisible()
    await expect(peer.locator('.tasks')).toContainText('已有团队案件')
    await expect(peer.locator('.team-board')).not.toContainText('原案当事人')
    await expect(peer.locator('.team-board')).not.toContainText('个人私有事项')
    await click(peer, '查看任务')
    await field(peer, '拒收原因（接收时无需填写）').fill('需要另行安排')
    await click(peer, '拒收')
    await expect(peer.getByText('已拒收任务。')).toBeVisible()
    await refresh(page)
    await expect(title(page, '已拒收')).toBeVisible()
    await expect(title(page, '需要另行安排')).toBeVisible()
    await click(page, '重新分派')
    await expect(field(page, '任务标题')).toHaveValue('核实 [手机] 付款凭证')
    await expect(field(page, '办理期限')).toHaveValue(day(4))
    await expect(field(page, '经办人登录账号')).toHaveValue('')
    await expect(field(page, '办理说明')).toHaveValue('')
    await page.getByLabel('经办方式').selectOption({ label: '本人经办' })
    await click(page, '保存到账号')
    await expect(title(page, '办理中')).toBeVisible()
    await click(page, '返回看板')
    await expect(title(page, '已拒收')).toBeVisible()
    await expect(title(page, '核实 [手机] 付款凭证')).toHaveCount(2)
  } finally {
    await peer.close()
  }
})

test('案件历史翻页后保留查看位置，后台同步及时隐藏已撤回的旧任务', async ({ page, browser }) => {
  const peer = await browser.newPage({ baseURL: portal, viewport: mobile })
  try {
    const [, handler] = await Promise.all([join(page), join(peer)])
    const path = '/user/board'
    const first = await create(page, path, { caseName: '同步测试', title: '旧任务甲', handler })
    const token = await page.evaluate(() => localStorage.getItem('token'))
    const info = await page.request.get('/api/user/board/' + first, {
      headers: { Authorization: 'Bearer ' + token },
    })
    const { caseId } = (await info.json()).data
    const second = await create(page, path, { caseId, title: '任务乙', handler })
    for (const id of [first, second]) {
      await create(peer, path + '/' + id, { revision: 1, action: 'ACCEPT' })
    }
    for (let revision = 2; revision < 23; revision++) {
      await create(peer, path + '/' + second, { revision, action: 'NOTE', note: '核查进展 ' + revision })
    }
    await peer.goto(board)
    await click(peer, '按案件看')
    await click(peer, '查看案件')
    await peer.getByText('案件操作记录', { exact: true }).click()
    const events = peer.locator('.history .event')
    await expect(events).toHaveCount(20)
    await click(peer, '查看更早记录')
    await expect(events).toHaveCount(25)
    const history = peer.locator('.history')
    await expect(history).toContainText('旧任务甲')
    const fresh = peer.waitForResponse((r) => r.url().endsWith('/board/cases/' + caseId + '/history'))
    await refresh(peer)
    await fresh
    await expect(events).toHaveCount(25)
    await create(page, path + '/' + first, { revision: 2, action: 'CANCEL', note: '取消第一项' })
    await peer.bringToFront()
    await peer.evaluate(() => window.dispatchEvent(new Event('focus')))
    await expect(history).not.toContainText('旧任务甲')
    await click(peer, '查看更早记录')
    await expect(events).toHaveCount(23)
    await expect(history).toContainText('任务乙')
    await expect(history).not.toContainText('旧任务甲')
    await checkWidth(peer)
    await create(page, path + '/' + second, { revision: 23, action: 'CANCEL', note: '关闭本案' })
    await peer.evaluate(() => window.dispatchEvent(new Event('focus')))
    await expect(peer.getByText('此案已没有可见任务。')).toBeVisible()
    await expect(peer.locator('.team-board')).not.toContainText('同步测试')
  } finally {
    await peer.close()
  }
})

test('手机从指定日期新建团队任务，提醒和日程定位后办结即移出待办', async ({ page }) => {
  await join(page)
  await page.setViewportSize(mobile)
  const date = day(0)
  const month = date.slice(0, 7)
  await page.goto('/agenda?kind=BOARD&month=' + month + '&day=' + date)
  await click(page, '新建团队任务')
  await expect(field(page, '办理期限')).toHaveValue(date)
  await field(page, '团队案件名').fill('移动办案')
  await field(page, '任务标题').fill('核对已签收文件')
  await field(page, '办理说明').fill('私有内容仅在任务内展示')
  await click(page, '保存到账号')
  await expect(title(page, '办理中')).toBeVisible()
  const back = page.getByRole('link', { name: '‹ 返回我的日程' })
  await back.click()
  const task = page.getByRole('article', { name: '核对已签收文件' })
  await expect(task).toContainText('今天到期')
  await expect(task).not.toContainText('私有内容')
  await checkWidth(page)
  await page.goto('/notifications?tab=reminders&kind=BOARD&view=TODAY')
  await expect(task).toContainText('移动办案')
  await task.getByRole('link', { name: '核对已签收文件' }).click()
  await expect(page.getByText(/已定位提醒 · 团队任务/)).toBeVisible()
  await task.getByRole('link', { name: '处理团队任务 · 移动办案' }).click()
  await expect(title(page, '私有内容仅在任务内展示')).toBeVisible()
  await note(page).fill('已办结签收核验')
  await click(page, '完成任务')
  await expect(title(page, '已办结')).toBeVisible()
  await back.click()
  await expect(page.getByText('此项已处理、改期或不可用')).toBeVisible()
  await expect(task).toHaveCount(0)
  await checkWidth(page)
})

test('案件发起人按人汇总当前步骤，进度表默认隐藏名称且不传办理说明', async ({ page, browser }, info) => {
  const peer = await browser.newPage({ baseURL: portal })
  const other = await browser.newPage({ baseURL: portal })
  try {
    const [, handler, reviewer] = await Promise.all([join(page), join(peer), join(other)])
    const path = '/user/board'
    const caseName = '模拟案件　设备交付争议'
    const first = await create(page, path, {
      caseName,
      title: '追查缺失的送货回单',
      due: day(-2),
      handler,
      reviewer,
      brief: '仅供本案查看的模拟说明',
    })
    const token = await page.evaluate(() => localStorage.getItem('token'))
    const infoResponse = await page.request.get('/api/user/board/' + first, {
      headers: { Authorization: 'Bearer ' + token },
    })
    expect(infoResponse.headers()['cache-control']).toContain('no-store')
    const { caseId } = (await infoResponse.json()).data
    const append = (title, offset, fields = {}) =>
      create(page, path, { title, caseId, due: offset === null ? null : day(offset), ...fields })
    const act = (user, id, revision, action) =>
      create(user, path + '/' + id, { revision, action, note: '隐藏的处理意见' })
    await act(peer, first, 1, 'ACCEPT')
    await act(peer, first, 2, 'SUBMIT')
    await act(other, first, 3, 'RETURN')
    const second = await append('复核设备验收日期', 0, { handler, reviewer })
    await act(peer, second, 1, 'ACCEPT')
    await act(peer, second, 2, 'SUBMIT')
    await append('确认对账联系人 13800000000', 3, { handler })
    await append('整理庭审材料清单', null)
    const done = await append('核实采购合同原件', -4)
    await act(page, done, 1, 'SUBMIT')
    const stopped = await append('补调重复的收据', -1, { handler })
    await act(page, stopped, 1, 'CANCEL')
    await page.goto(board)
    await click(page, '按案件看')
    const searching = page.waitForRequest(
      (r) => r.url().endsWith('/board/search') && r.postDataJSON().keyword === '设备交付',
    )
    await field(page, '团队检索').fill('设备交付')
    await click(page, '检索')
    expect((await searching).method()).toBe('POST')
    await click(page, '查看案件')
    const header = '按人汇总与进度表'
    await page.getByText(header, { exact: true }).click()
    const box = page.locator('.handoff')
    await expect(box).toContainText('4 项待处理')
    await expect(box).toContainText('逾期 1 项，今日到期 1 项，未定期限 1 项')
    await expect(box.locator('article')).toHaveCount(3)
    await expect(box.locator('article').filter({ hasText: '#' + reviewer.id })).toContainText('待复核 1')
    await expect(box.getByRole('checkbox')).not.toBeChecked()
    for (const titles of [false, true]) {
      if (titles) await box.getByRole('checkbox').check()
      const download = page.waitForEvent('download')
      const report = page.waitForResponse((r) => r.url().endsWith('/progress?titles=' + titles))
      await click(page, '导出案件进度表 Word')
      const fields = JSON.stringify((await (await report).json()).data)
      expect(fields.includes('title')).toEqual(titles)
      expect(fields.includes('模拟说明') || fields.includes('处理意见')).toBe(false)
      const file = await download
      expect(file.suggestedFilename()).toBe('案件进度表-' + caseId + '-' + day(0) + '.docx')
      await file.saveAs(info.outputPath(titles ? 'with-titles.docx' : 'no-titles.docx'))
    }
    await page.setViewportSize(mobile)
    await checkWidth(page)
    await box.scrollIntoViewIfNeeded()
    await snapshot(page, 'case-progress-mobile')
    await peer.goto(board)
    await click(peer, '按案件看')
    await click(peer, '查看案件')
    await expect(peer.getByText('案件操作记录', { exact: true })).toBeVisible()
    await expect(peer.getByText(header, { exact: true })).toHaveCount(0)
  } finally {
    await peer.close()
    await other.close()
  }
})

test('另一标签页退出时，带未提交意见和材料的团队页清除旧账号内容', async ({ page, context }) => {
  await page.goto('/register')
  await register(page)
  await expect(page).toHaveURL('/')
  const task = await create(page, '/user/board', {
    caseName: '前一账号的项目',
    title: '前一账号的私有任务',
    brief: '前一账号的说明',
  })
  await page.goto(board + '&task=' + task)
  await expect(title(page, '前一账号的说明')).toBeVisible()
  await note(page).fill('前一账号的草稿')
  await page.getByText('添加材料文字', { exact: true }).click()
  await field(page, '共享文字').fill('未提交的材料')
  const dialogs = []
  page.on('dialog', async (dialog) => {
    dialogs.push(dialog.type())
    await dialog.dismiss()
  })
  const other = await context.newPage()
  await other.goto('/')
  await click(other, '账户菜单')
  await other.getByText('退出登录').click()
  await expect(page.getByRole('link', { name: '登录使用团队办案' })).toBeVisible()
  await expect(page.locator('.team-board')).not.toContainText('前一账号')
  await expect(note(page)).toHaveCount(0)
  await expect(field(page, '共享文字')).toHaveCount(0)
  expect(dialogs).toEqual([])
  await other.goto('/register')
  await register(other)
  await expect(other).toHaveURL('/')
  await expect(page.locator('.team-board [role=alert]')).toBeVisible()
  await expect(page.locator('.team-board')).not.toContainText('前一账号')
})

interceptTest('个人档案保存中切换工具，回到归档仍可更新并保留期间的修改', async ({ page }) => {
  await join(page)
  await page.goto('/studio?tab=export')
  await field(page, '案件名称').fill('保存前的名称')
  await field(page, '档案口令').fill(randomBytes(16).toString('hex'))
  let release
  const wait = new Promise((resolve) => (release = resolve))
  await page.route('**/api/user/studio-archives', async (route) => {
    if (route.request().method() === 'POST') await wait
    await route.continue()
  })
  const started = page.waitForRequest(
    (r) => r.url().endsWith('/api/user/studio-archives') && r.method() === 'POST',
  )
  const finished = page.waitForResponse(
    (r) => r.url().endsWith('/api/user/studio-archives') && r.request().method() === 'POST',
  )
  await click(page, '另存到账号')
  await started
  try {
    await click(page, '进度与结案')
    await field(page, '案件名称').fill('同步时新增的内容')
  } finally {
    release()
  }
  expect((await finished).status()).toBe(200)
  await click(page, '报告归档')
  await expect(field(page, '案件名称')).toHaveValue('同步时新增的内容')
  await expect(field(page, '档案口令')).toBeEnabled({ timeout: 3500 })
  await expect(field(page, '档案口令')).toHaveValue('')
  await expect(button(page, '更新关联档案')).toBeEnabled()
  await expect(page.getByText('同步期间出现新修改，请再次保存。')).toBeVisible()
})

interceptTest('档案恢复时切换工具，即使已回到归档也不让延迟响应覆盖新内容', async ({ page }) => {
  await join(page)
  const key = randomBytes(16).toString('hex')
  await page.goto('/studio?tab=export')
  await field(page, '案件名称').fill('上一份档案')
  await field(page, '档案口令').fill(key)
  await click(page, '另存到账号')
  await expect(page.getByText(/已同步到个人档案/)).toBeVisible()
  let release
  const wait = new Promise((resolve) => (release = resolve))
  let intercepted
  const started = new Promise((resolve) => (intercepted = resolve))
  await page.route('**/api/user/studio-archives/*', async (route) => {
    const response = await route.fetch()
    expect(response.status()).toBe(200)
    intercepted()
    await wait
    await route.fulfill({ response })
  })
  await field(page, '档案口令').fill(key)
  await click(page, '恢复到本页')
  await started
  try {
    await click(page, '卷宗证据')
    await field(page, '案件名称').fill('刚输入的案件')
    await click(page, '报告归档')
    // A switch must cancel the outstanding read without waiting for the delayed response.
    await expect(page.getByText(/本次恢复已取消/)).toBeVisible()
    await expect(button(page, '恢复到本页')).toBeEnabled()
  } finally {
    release()
  }
  await expect(page.getByText(/本次恢复已取消/)).toBeVisible()
  await expect(field(page, '案件名称')).toHaveValue('刚输入的案件')
  await expect(button(page, '恢复到本页')).toBeEnabled()
  await click(page, '刷新档案列表')
  await expect(page.getByText(/本次恢复已取消/)).toHaveCount(0)
  await field(page, '档案口令').fill(key)
  await click(page, '恢复到本页')
  await expect(field(page, '案件名称')).toHaveValue('上一份档案')
})

test('段落批注跨页定位、答复与撤权', async ({ page, browser }, info) => {
  const agent = await browser.newPage({ baseURL: portal, viewport: mobile }),
    reviewer = await browser.newPage({ baseURL: portal })
  try {
    const [, handler, second] = await Promise.all([join(page), join(agent), join(reviewer)])
    await page.goto('/regulations')
    await page.locator('.report-entry').click()
    await page.getByPlaceholder('法律检索报告').fill('签收单摘录')
    await page.locator('.report textarea').fill('首轮核对')
    await click(page, '保存为新版本')
    await expect(page.locator('.archive')).toContainText('已用 1/100')
    await page.locator('.report textarea').fill('模拟文字 仅供经办人查看 13800138000')
    await click(page, '保存为新版本')
    await expect(page.locator('.archive')).toContainText('已用 2/100')
    await page.goto(board)
    await click(page, '新建任务')
    await field(page, '团队案件名').fill('模拟交付案')
    await field(page, '任务标题').fill('核对签收记录')
    await field(page, '办理期限').fill(day(2))
    await field(page, '办理说明').fill('确认交付地点')
    await page.getByLabel('经办方式').selectOption({ label: '分派给其他账号' })
    await page.getByLabel('复核方式').selectOption({ label: '指定其他账号复核' })
    for (const [label, person] of [
      ['经办人', handler],
      ['复核人', second],
    ]) {
      await field(page, label + '编号').fill(String(person.id))
      await field(page, label + '登录账号').fill(person.account)
    }
    await click(page, '确认分派')
    await expect(title(page, '待接收')).toBeVisible()
    await page.getByText('添加材料文字', { exact: true }).click()
    await field(page, '材料简称').fill('交付记录')
    const body = Array.from({ length: 24 }, (_, i) => '核查项目 ' + (i + 1)).join('\n\n')
    await field(page, '共享文字').fill(body)
    await page.getByLabel('允许查看').selectOption('BOTH')
    await click(page, '保存材料')
    await expect(button(page, '停止共享')).toBeVisible()
    await agent.goto(board)
    await click(agent, '查看任务')
    const shared = p => p.locator('.shared-review')
    await expect(shared(agent)).toHaveCount(0)
    await click(agent, '接收任务')
    await refresh(page)
    for (const p of [page, agent]) {
      await shared(p).locator('summary').click()
      await expect(field(p, '事实核对')).toBeEditable()
    }
    await field(agent, '事实核对').fill('经办修改')
    await field(page, '事实核对').fill('发起人修改')
    const savedRequest = page.waitForRequest(r => r.method() === 'POST' && r.url().endsWith('/review-draft'))
    await click(page, '保存事实核对')
    await expect(shared(page)).toContainText('版本 1')
    const req = await savedRequest
    const edit = async (p, body) => {
      const headers = { Authorization: 'Bearer ' + await p.evaluate(() => localStorage.getItem('token')) }
      const result = await p.request.post(req.url(), { headers, data: { ...req.postDataJSON(), body } })
      return (await result.json()).code
    }
    expect(await edit(agent, '旧版本覆盖')).toBe(409)
    expect([403, 404]).toContain(await edit(reviewer, '未获复核权限'))
    await field(agent, '争议分析').fill('独立段落')
    await click(agent, '保存争议分析')
    await expect(shared(agent).locator('.conflict')).toContainText('发起人修改')
    await expect(field(agent, '事实核对')).toHaveValue('经办修改')
    await shared(agent).locator('.conflict').scrollIntoViewIfNeeded()
    await agent.screenshot({ path: info.outputPath('conflict.png') })
    await field(agent, '事实核对').fill('经办修改和发起人修改')
    await click(agent, '已合并，保留本页待保存')
    await click(agent, '保存事实核对')
    await expect(shared(agent)).toContainText('版本 2')
    await expect(field(page, '事实核对')).toHaveValue('经办修改和发起人修改')
    await expect(field(page, '争议分析')).toHaveValue('独立段落')
    const draftFile = agent.waitForEvent('download')
    await click(agent, '导出审阅稿 Word')
    expect((await draftFile).suggestedFilename()).toContain('协同审阅稿')
    await shared(agent).locator('summary').click()
    await note(agent).fill('已核查')
    await click(agent, '提交复核')
    await expect(title(agent, '待复核')).toBeVisible()
    await reviewer.goto(board)
    await click(reviewer, '查看任务')
    await click(reviewer, '查看文字')
    await click(reviewer, '下一组')
    await click(reviewer.locator('[data-line="23"]'), '批注此段')
    await field(reviewer, '段落批注').fill('补充交付日期')
    await note(reviewer).fill('请逐段核对')
    await expect(button(reviewer, '退回补查')).toBeDisabled()
    await click(reviewer, '加入复核意见')
    await expect(reviewer.getByLabel(/逐条复核意见/)).toHaveValue(/^【材料 #\d+ · 第23段】补充交付日期$/)
    const questions = reviewer.getByLabel(/逐条复核意见/)
    await questions.fill((await questions.inputValue()) + '\n普通意见不应导出')
    await click(reviewer, '退回补查')
    await expect(title(reviewer, '已退回')).toBeVisible()
    await refresh(agent)
    await click(agent, '定位原段')
    const target = agent.locator('.reader .target')
    await expect(target).toContainText('核查项目 23')
    await expect(target).toBeInViewport()
    await checkWidth(agent)
    await agent.screenshot({ path: info.outputPath('paragraph.png') })
    await click(agent, '返回复核意见')
    await expect(button(agent, '定位原段')).toBeFocused()
    await refresh(page)
    await click(page, '停止共享')
    await expect(button(page, '停止共享')).toHaveCount(0)
    await refresh(agent)
    await expect(agent.locator('.reader')).toHaveCount(0)
    await expect(button(agent, '定位原段')).toHaveCount(0)
    await expect(agent.locator('.issues')).toContainText('当前无权查看')
    await expect(agent.locator('.issues')).not.toContainText('核查项目 23')
    const summary = agent.locator('.review-summary')
    await summary.locator('summary').click()
    await field(agent, '批注范围').selectOption('paragraph')
    await expect(summary).toContainText('筛选结果 1 条')
    await field(agent, '批注状态').selectOption('RESOLVED')
    await expect(summary).toContainText('筛选结果 0 条')
    await field(agent, '批注状态').selectOption('OPEN')
    const reviewFile = agent.waitForEvent('download')
    await click(agent, '导出批注 Word')
    const file = info.outputPath('reviews.docx')
    await (await reviewFile).saveAs(file)
    const { unzipSync, strFromU8 } = createRequire(new URL('../../pc-portal/package.json', import.meta.url))('fflate')
    const xml = strFromU8(unzipSync(await readFile(file))['word/document.xml'])
    expect(xml).toContain('段落批注')
    expect(xml).toContain('补充交付日期')
    expect(xml).not.toContain('普通意见不应导出')
    expect(xml).not.toContain('核查项目 23')
    await summary.locator('summary').click()
    for (const question of ['补充交付日期', '普通意见不应导出']) {
      const card = agent.locator('.issues article').filter({ hasText: question })
      await click(card, '答复意见')
      await field(agent, '逐条答复').fill('已核对交付日期')
      await click(agent, '提交答复')
      await expect(card).toContainText('待确认')
    }
    await note(agent).fill('已补充')
    await click(agent, '提交复核')
    await expect(title(agent, '待复核')).toBeVisible()
    await refresh(reviewer)
    for (const count of [1, 0]) {
      await button(reviewer, '确认该条').first().click()
      await click(reviewer, '确认意见已解决')
      await expect(button(reviewer, '确认该条')).toHaveCount(count)
    }
    await expect(button(reviewer, '确认该条')).toHaveCount(0)
    await note(reviewer).fill('复核完成')
    await click(reviewer, '复核通过')
    await expect(title(reviewer, '已办结')).toBeVisible()
    await reviewer.locator('.review-summary summary').click()
    await expect(reviewer.locator('.review-summary')).toContainText('100%')
    await expect(reviewer.locator('.review-summary')).toContainText('已核对交付日期')
    await shared(reviewer).locator('summary').click()
    await expect(field(reviewer, '争议分析')).toHaveValue('独立段落')
    await expect(field(reviewer, '争议分析')).not.toBeEditable()
  } finally {
    await agent.close()
    await reviewer.close()
  }
})
