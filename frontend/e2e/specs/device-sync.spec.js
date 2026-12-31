import { randomBytes } from 'node:crypto'
import { interceptTest as test, register, loginAdmin, create, button, expect } from '../fixtures.js'
import { portal } from '../playwright.config.js'

test('异设备消息已读状态同步，断网保留旧列表，联网后更新',async ({page,context,browser})=>{
  await page.goto('/register')
  const password = randomBytes(10).toString('hex')
  const name = await register(page,'个人',password)
  await expect(page).toHaveURL('/')
  const manager = await context.newPage()
  await loginAdmin(manager,'/system/feedback')
  const entry = await create(page,'/user/feedback',{title:'同步消息验证',content:'希望增加多设备提醒。',type:'SUGGESTION'})
  await create(manager,'/user/feedback/'+entry.id+'/reply',{reply:'已收到建议。'},true)
  await page.goto('/notifications')
  await expect(page.locator('article.fresh')).toHaveCount(1)
  const other = await browser.newContext({baseURL:portal,viewport:{width:375,height:812}})
  try {
    const phone = await other.newPage()
    await phone.goto('/login')
    await phone.locator('[name=account]').fill(name)
    await phone.locator('[name=password]').fill(password)
    await button(phone,'登录').click()
    await expect(phone).toHaveURL('/')
    await phone.goto('/notifications')
    await page.bringToFront()
    await context.setOffline(true)
    await button(phone,'标为已读').click()
    await expect(phone.locator('article.fresh')).toHaveCount(0)
    await expect(page.locator('.sync-state')).toContainText('保留')
    await expect(page.locator('article.fresh')).toHaveCount(1)
    await context.setOffline(false)
    await expect(page.locator('article.fresh')).toHaveCount(0)
    await expect(page.locator('article')).toHaveCount(1)
    await expect(page.locator('.sync-state')).toContainText('已同步')
  } finally { await context.setOffline(false); await other.close() }
})
