import { interceptTest as test, expect, button, checkWidth, loginAdmin } from '../fixtures.js'

const sourceUrl = 'https://flk.npc.gov.cn/detail?id=' + 'b'.repeat(32)
const requestedAt = '2026-12-29T01:10:01Z'

async function prepare(page, failOnce = false) {
  const rows = [
    { title: '地方条例复查样例', feed: 'local', reason: 'DOC', sourceUrl, checkedAt: '2026-12-29 09:00:00' },
    {
      title: '条号待核样例',
      feed: 'national',
      reason: 'ARTICLES',
      sourceUrl: sourceUrl + '&from=other',
      checkedAt: '2026-12-29 09:00:00',
    },
    {
      title: '典型案例拆分样例',
      feed: 'court',
      reason: 'CASE_SPLIT',
      sourceUrl: 'https://www.court.gov.cn/zixun/xiangqing/111.html',
      checkedAt: '2026-12-28 14:26:00',
    },
  ]
  const actions = []
  await page.route('**/api/case/library/reviews/search', async (route) => {
    const { keyword, feed, queuedOnly, reason } = route.request().postDataJSON()
    const filtered = rows.filter(
      (r) => (!keyword || r.title.includes(keyword)) && (!queuedOnly || r.requestedAt),
    )
    const items = filtered.filter((r) => (!feed || r.feed === feed) && (!reason || r.reason === reason))
    const sumBy = (list, key) => Object.fromEntries(list.map((r) => [r[key], 1]))
    await route.fulfill({
      json: {
        code: 0,
        data: {
          items,
          total: items.length,
          page: 1,
          pages: 1,
          size: 20,
          counts: sumBy(
            filtered.filter((r) => !reason || r.reason === reason),
            'feed',
          ),
          reasonCounts: sumBy(
            filtered.filter((r) => !feed || r.feed === feed),
            'reason',
          ),
        },
      },
    })
  })
  await page.route('**/api/case/library/reviews/export', async (route) => {
    const { feed, reason, queuedOnly, keyword } = route.request().postDataJSON()
    const items = rows.filter((r) => (!feed || r.feed === feed) && (!reason || r.reason === reason)
      && (!queuedOnly || r.requestedAt) && (!keyword || r.title.includes(keyword)))
    await route.fulfill({ json: { code: 0, data: { items, total: items.length, truncated: false } } })
  })
  await page.route('**/api/case/library/reviews/recheck', async (route) => {
    actions.push(route.request().postDataJSON())
    if (failOnce && actions.length === 1) {
      await route.fulfill({ status: 503, json: { code: 503, msg: '服务暂不可用' } })
      return
    }
    rows[0].requestedAt = requestedAt
    await route.fulfill({ json: { code: 0, data: { queued: true, requestedAt } } })
  })
  await loginAdmin(page, '/regulation-manage')
  await button(page, '待复核原文').click()
  const panel = page.getByRole('region', { name: '待复核原文' })
  await expect(panel.getByText('匹配 3 项')).toBeVisible()
  return { panel, actions, rows }
}

async function capture(panel, name) {
  if (process.env.FZT_TEST_SCREENSHOTS === '1') {
    await panel.screenshot({ path: test.info().outputPath(name + '.png'), animations: 'disabled' })
  }
}

async function readCsv(download) {
  const stream = await download.createReadStream()
  const chunks = []
  for await (const chunk of stream) chunks.push(chunk)
  const file = Buffer.concat(chunks)
  expect(file.subarray(0,3).toString('hex')).toBe('efbbbf')
  const lines = file.toString('utf8').slice(1).split('\r\n')
  expect(lines[0]).toContain('"来源","原文标题","复核原因"')
  return lines.slice(1)
}

test('原文复查按原因筛选，只有确定版本可排队，处理后刷新移出', async ({ page }) => {
  const { panel, actions, rows } = await prepare(page)
  await expect(panel.getByText('案例拆分待核', { exact: true })).toBeVisible()
  await expect(button(panel, '复查此版本')).toHaveCount(1)
  await capture(panel, 'library-reviews')
  await panel.getByLabel('复核原因').selectOption('ARTICLES')
  await expect(panel.getByText('匹配 1 项')).toBeVisible()
  await expect(panel.getByText('条号待核样例 ↗')).toBeVisible()
  await expect(button(panel, '复查此版本')).toHaveCount(0)
  const downloadPromise = page.waitForEvent('download')
  await button(panel, '导出 CSV').click()
  const download = await downloadPromise
  expect(download.suggestedFilename()).toBe('待复核原文清单.csv')
  await expect(panel.getByRole('status').filter({ hasText: '已导出 1 项待复核原文' })).toBeVisible()
  const csv = await readCsv(download)
  expect(csv).toHaveLength(1)
  expect(csv[0]).toContain('"条号待核样例"')
  expect(csv[0]).toContain(rows[1].sourceUrl)
  await button(panel, '重置筛选').click()
  await button(panel, '复查此版本').click()
  await expect(panel.getByText('排队中 · 2026-12-29 09:10 提交')).toBeVisible()
  await panel.getByRole('checkbox', { name: '仅看排队中' }).check()
  await expect(panel.getByText('匹配 1 项')).toBeVisible()
  await expect(button(panel, '复查此版本')).toHaveCount(0)
  expect(actions).toEqual([{ sourceUrl }])
  await capture(panel, 'library-recheck')
  rows.shift()
  await button(panel, '刷新复核列表').click()
  await expect(panel.getByText('匹配 0 项')).toBeVisible()
  await expect(button(panel, '导出 CSV')).toBeDisabled()
  await button(panel, '重置筛选').click()
  await expect(panel.getByText('匹配 2 项')).toBeVisible()
  await expect(panel.getByText('地方条例复查样例 ↗')).toHaveCount(0)
})

test('原文复查连接中断后可重试，窄屏筛选与队列不遮挡', async ({ page }) => {
  const { panel, actions } = await prepare(page, true)
  await page.setViewportSize({ width: 390, height: 844 })
  await button(panel, '复查此版本').click()
  await expect(panel.getByRole('alert')).toContainText('暂未确认排队结果')
  await button(panel, '复查此版本').click()
  await expect(panel.getByText(/排队中 · /)).toBeVisible()
  await expect(panel.getByRole('alert')).toHaveCount(0)
  await checkWidth(page)
  await expect
    .poll(() => panel.evaluate((node) => node.scrollWidth - node.clientWidth))
    .toBeLessThanOrEqual(1)
  expect(actions).toEqual([{ sourceUrl }, { sourceUrl }])
  await capture(panel, 'library-recheck-mobile')
})

test('复核清单导出 CSV 保留中文与引号，处理特殊标题和超出上限的提示', async ({ page }) => {
  const { panel, rows } = await prepare(page)
  await page.setViewportSize({ width: 375, height: 780 })
  await panel.getByRole('searchbox').fill('地方')
  await expect(button(panel, '导出 CSV')).toBeDisabled()
  await button(panel, '查找原文').click()
  await expect(panel.getByText('匹配 1 项')).toBeVisible()
  await page.route('**/api/case/library/reviews/export', async route => {
    expect(route.request().postDataJSON().keyword).toBe('地方')
    const items = [
      { ...rows[0], title: '  =1+2,"地方"\r\n第二行', requestedAt },
      { ...rows[2], title: '＠中文标题', sourceUrl: 'https://example.invalid/' },
    ]
    await route.fulfill({ json: { code: 0, data: { items, truncated: true, total: 3 } } })
  }, { times: 1 })
  const download = page.waitForEvent('download')
  await button(panel, '导出 CSV').click()
  const csv = await readCsv(await download)
  expect(csv).toHaveLength(2)
  expect(csv[0]).toContain('"\u0027  =1+2,""地方"" 第二行"')
  expect(csv[0]).toContain('2026-12-29 09:10')
  expect(csv[1]).toContain('"\u0027＠中文标题"')
  expect(csv[1]).not.toContain('example.invalid')
  await expect(panel.getByText(/已导出前 2 项/)).toBeVisible()
  await checkWidth(page)
})

test('导出 CSV 时切换来源会放弃旧响应，清单变化时可重新查询', async ({ page }) => {
  const { panel, rows } = await prepare(page)
  let release
  const pending = new Promise(resolve => { release = resolve })
  let started
  const ready = new Promise(resolve => { started = resolve })
  const downloaded = []
  page.on('download', d => downloaded.push(d.suggestedFilename()))
  await page.route('**/api/case/library/reviews/export', async route => {
    started()
    await pending
    await route.fulfill({ json: { code: 0, data: { items: rows, total: 3 } } })
  }, { times: 1 })
  const download = button(panel, '导出 CSV')
  await download.click()
  await ready
  await panel.getByLabel('复核原因').selectOption('ARTICLES')
  await expect(panel.getByText('匹配 1 项')).toBeVisible()
  release()
  await expect(download).toBeEnabled()
  await page.route('**/api/case/library/reviews/export', route =>
    route.fulfill({ json: { code: 0, data: { items: [], total: 0 } } }), { times: 1 })
  await download.click()
  await expect(panel.getByText(/没有可导出的匹配项/)).toBeVisible()
  expect(downloaded).toEqual([])
  const save = page.waitForEvent('download')
  await download.click()
  expect(await readCsv(await save)).toHaveLength(1)
})
