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

test('原文复查按原因筛选，只有确定版本可排队，处理后刷新移出', async ({ page }) => {
  const { panel, actions, rows } = await prepare(page)
  await expect(panel.getByText('案例拆分待核', { exact: true })).toBeVisible()
  await expect(button(panel, '复查此版本')).toHaveCount(1)
  await capture(panel, 'library-reviews')
  await panel.getByLabel('复核原因').selectOption('ARTICLES')
  await expect(panel.getByText('匹配 1 项')).toBeVisible()
  await expect(panel.getByText('条号待核样例 ↗')).toBeVisible()
  await expect(button(panel, '复查此版本')).toHaveCount(0)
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
