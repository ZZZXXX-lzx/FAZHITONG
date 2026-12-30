import { interceptTest as test, expect, register, button } from '../fixtures.js'

const url = '/regulations?keyword=劳动合同法第七条&edition=recent'
const open = async p => {
  await p.goto(url)
  await p.locator('.report-entry').click()
}
const signup = async p => {
  await p.goto('/register')
  await register(p)
  await expect(p).toHaveURL('/')
}
const status = p => p.locator('.cloud [role=status]')
const notes = p => p.locator('.report textarea')
const accept = p => p.once('dialog', d => d.accept())

test('个人草稿跨窗口恢复，旧稿冲突和删除重建均不覆盖', async ({ page, browser }, info) => {
  await signup(page)
  await page.goto(url)
  await page.locator('.hit-item').first().click()
  await page.getByLabel('选取第七条', { exact: true }).check()
  await button(page, '加入检索报告').click()
  await page.keyboard.press('Escape')
  await page.locator('.report-entry').click()
  await page.getByPlaceholder('法律检索报告').fill('劳动合同研究')
  await button(page, '保存并开启自动保存').click()
  await expect(status(page)).toHaveText('已保存到账号')
  await notes(page).fill('核对第七条')
  await expect(status(page)).toHaveText('已保存到账号')
  const second = await browser.newPage({ storageState: await page.context().storageState(), viewport: { width: 320, height: 740 } })
  try {
    await open(second)
    await button(second, '读取账号草稿').click()
    await expect(notes(second)).toHaveValue('核对第七条')
    await expect(second.locator('.report article')).toContainText('第七条')
    await expect(second.getByPlaceholder('法律检索报告')).toHaveValue('劳动合同研究')
    await second.locator('.el-dialog:visible').last().screenshot({ path: info.outputPath('mobile.png') })
    await button(page, '暂停同步').click()
    await notes(page).fill('新意见')
    await expect(button(page, '保存并恢复同步')).toBeVisible()
    await button(page, '保存并恢复同步').click()
    await expect(status(page)).toHaveText('已保存到账号')
    await notes(second).fill('旧设备意见')
    await expect(status(second)).toContainText('变更或删除')
    await expect(notes(second)).toHaveValue('旧设备意见')
    accept(second)
    await button(second, '读取账号草稿').click()
    await expect(notes(second)).toHaveValue('新意见')
    accept(page)
    await button(page, '删除账号草稿').click()
    await expect(status(page)).toContainText('已删除')
    await button(page, '保存并开启自动保存').click()
    await expect(status(page)).toHaveText('已保存到账号')
    accept(second)
    await button(second, '删除账号草稿').click()
    await expect(status(second)).toContainText('变更或删除')
    accept(page)
    await button(page, '删除账号草稿').click()
    await expect(status(page)).toContainText('已删除')
  } finally { await second.close() }
})

test('账号隔离，断网保留本页并可手动重试', async ({ page, browser }) => {
  await signup(page)
  await open(page)
  await notes(page).fill('甲账号')
  await page.route('**/case/research/report', r => r.abort())
  await button(page, '保存并开启自动保存').click()
  await expect(status(page)).toContainText('未保存')
  await page.unroute('**/case/research/report')
  await button(page, '保存并开启自动保存').click()
  await expect(status(page)).toHaveText('已保存到账号')
  const other = await browser.newPage()
  try {
    await signup(other)
    await open(other)
    await button(other, '读取账号草稿').click()
    await expect(status(other)).toContainText('暂无草稿')
    await expect(notes(other)).toHaveValue('')
  } finally { await other.close() }
  accept(page)
  await button(page, '删除账号草稿').click()
  await expect(status(page)).toContainText('已删除')
})

test('首次保存期间继续输入，最后一次改动自动补存，刷新后可读取', async ({ page }) => {
  const path = '/api/case/research/report'
  const anon = await page.request.get(path)
  expect(anon.status() === 401 || (await anon.json()).code === 401).toBeTruthy()
  await signup(page)
  await open(page)
  await notes(page).fill('原始说明')
  let release
  const hold = new Promise(resolve => { release = resolve })
  await page.route('**/case/research/report', async route => {
    await hold
    await route.continue()
  }, { times: 1 })
  const started = page.waitForRequest(r => r.url().endsWith(path) && r.method() === 'PUT')
  await button(page, '保存并开启自动保存').click()
  await started
  await notes(page).fill('继续输入的说明')
  release()
  await expect(status(page)).toHaveText('已保存到账号')
  await page.reload()
  await page.locator('.report-entry').click()
  await expect(notes(page)).toHaveValue('')
  await button(page, '读取账号草稿').click()
  await expect(notes(page)).toHaveValue('继续输入的说明')
  accept(page)
  await button(page, '删除账号草稿').click()
  await expect(status(page)).toContainText('已删除')
})
