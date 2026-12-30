import { test, expect, register } from '../fixtures.js'

test('归档并发到达上限只允许一份，删除后可继续保存', async ({ page }) => {
  await page.goto('/register')
  await register(page)
  await expect(page).toHaveURL('/')
  const headers = { Authorization: 'Bearer ' + await page.evaluate(() => localStorage.getItem('token')) }
  const path = '/api/case/research/report/versions'
  const save = async () => (await page.request.post(path, { headers, data: {
    report: { schema: 1, name: '额度验证', date: '', notes: '工作稿', items: [] },
  } })).json()
  const list = async () => (await (await page.request.get(path, { headers })).json()).data
  const remove = async id => (await page.request.delete(path + '/' + id, { headers })).json()
  try {
    for (let i = 0; i < 99; i++) expect((await save()).code).toBe(0)
    const result = await Promise.all([save(), save()])
    expect(result.map(r => r.code).sort()).toEqual([0, 409])
    const rows = await list()
    expect(rows).toHaveLength(100)
    expect((await remove(rows[0].id)).code).toBe(0)
    expect((await save()).code).toBe(0)
  } finally {
    for (const row of await list()) await remove(row.id)
  }
  expect(await list()).toHaveLength(0)
})
