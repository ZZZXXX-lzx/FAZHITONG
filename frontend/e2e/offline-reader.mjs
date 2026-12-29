// Single-file smoke and regression tests. No database, application server or network required.
import { test, after, before } from 'node:test'
import assert from 'node:assert/strict'
import { pathToFileURL } from 'node:url'
import { chromium, firefox, webkit, expect } from '@playwright/test'

const engine = process.env.PLAYWRIGHT_BROWSER || 'chromium'
const opts = engine === 'chromium' ? { channel: process.env.PLAYWRIGHT_CHANNEL || 'chrome' } : {}
const file = process.env.FZT_OFFLINE_FILE
const compact = process.env.FZT_OFFLINE_INDEX
if (!file) throw Error('请设置 FZT_OFFLINE_FILE，指向完整离线资料库')
let browser
before(async () => { browser = await ({ chromium, webkit, firefox })[engine].launch(opts) })
after(async () => { await browser?.close() })

const button = (p, name) => p.getByRole('button', { name, exact: true })
const group = (p, name) => p.locator('[data-group=' + name + ']').click()
const search = async (p, text) => {
  await p.locator('#term').fill(text)
  await p.locator('#submit').click()
}
const fits = async (p) => {
  const overflow = await p.evaluate(() => [document.documentElement, ...document.querySelectorAll('#detail, #catalog, #results, .mast')]
    .filter(el => el.clientWidth && el.scrollWidth - el.clientWidth > 2).map(el => el.id || el.tagName))
  assert.deepEqual(overflow, [])
}
async function offline(width, action, source = file) {
  const page = await browser.newPage({ offline: true, locale: 'zh-CN', viewport: { width, height: 812 } })
  try {
    const errors = []
    page.on('pageerror', e => errors.push(e.message))
    page.on('request', req => { if (/^https?:/.test(req.url())) errors.push(req.url()) })
    page.setDefaultTimeout(10000)
    await page.goto(pathToFileURL(source).href)
    await expect(page.locator('#total')).toHaveText('共 9,088 份资料')
    await action(page)
    await fits(page)
    assert.deepEqual(errors, [])
  } finally {
    await page.close()
  }
}

test('断网目录分列 9,088 份法规资料、6,097 个公开案例和 6,937 条索引，切换时保留筛选', () => offline(1366, async p => {
  await button(p, '收录说明').click()
  await expect(p.locator('#coverage')).toContainText('374,117 条编号正文')
  await button(p, '知道了').click()
  await p.locator('#next').click()
  await expect(p.locator('#page')).toHaveValue('2')
  await p.locator('#kind').selectOption('地方性法规')
  await expect(p.locator('#total')).toHaveText('共 6,764 份资料')
  await group(p, 'cases')
  await expect(p.locator('#total')).toHaveText('共 6,097 个案例')
  await group(p, 'links')
  await expect(p.locator('#total')).toHaveText('共 6,937 条原文')
  await p.locator('#change').selectOption('batches')
  await expect(p.locator('#total')).toHaveText('共 1,151 条原文')
  await group(p, 'laws')
  await expect(p.locator('#kind')).toHaveValue('地方性法规')
  await expect(p.locator('#total')).toHaveText('共 6,764 份资料')
}))

test('分块读取、简写条号、上下文、篇内检索及收录版本切换', () => offline(1180, async p => {
  await expect(p.locator('.law')).toHaveCount(40)
  await button(p, '后一组').click()
  await expect(p.locator('.law b').first()).toHaveText('第四十一条')
  await button(p, '前一组').click()
  await expect(p.locator('.law b').first()).toHaveText('第一条')
  await button(p, '民法典第577条').click()
  await expect(p.locator('.law b')).toHaveText('第五百七十七条')
  await button(p, '查看前后条文').click()
  await expect(p.locator('.law b').nth(2)).toHaveText('第五百七十七条')
  await p.getByLabel('在本篇查找').fill('1260')
  await button(p, '查找').click()
  await expect(p.locator('.law b')).toHaveText('第一千二百六十条')
  await button(p, '公司法').click()
  await expect(p.locator('#detail h2')).toHaveText('中华人民共和国公司法')
  await p.getByLabel('切换收录版本').selectOption({ index: 1 })
  await expect(p.locator('#detail .meta')).toContainText('2018-10-26')
  await expect(p.locator('#detail [role=status]')).toContainText('共 218 条')
  await p.locator('#back').click()
  await expect(p.locator('#detail .meta')).toContainText('2023-12-29')
}))

test('补条筛选与 UTF-8 目录导出覆盖全部匹配行', () => offline(1220, async p => {
  if (await p.locator('#change option[value=new]').count()) {
    await p.locator('#change').selectOption('new')
    await expect(p.locator('#total')).toHaveText('共 5,364 份资料')
  }
  await p.locator('#change').selectOption('fix')
  await expect(p.locator('#total')).toHaveText('共 6 份资料')
  const wait = p.waitForEvent('download')
  await p.locator('#download').click()
  const download = await wait
  const parts = []
  for await (const part of await download.createReadStream()) parts.push(part)
  const rows = Buffer.concat(parts).toString('utf8').split('\r\n')
  assert.equal(rows.length, 7)
  assert.ok(rows[0].startsWith('\uFEFF"标题"'))
  assert.ok(rows.some(r => r.includes('辽宁省法律援助条例')))
  assert.ok(rows.some(r => r.includes('陕西省养老服务条例')))
  await search(p, '辽宁省法律援助条例第四十一条')
  await expect(p.locator('.law')).toContainText('施行')
  await search(p, '不存在的法规测试词99001')
  await expect(p.locator('#total')).toContainText('未找到')
  await expect(p.locator('#download')).toBeDisabled()
}))

test('终止全库正文扫描后检索子集，不被延迟完成的旧查询覆盖', () => offline(1280, async p => {
  await p.locator('#full').check()
  await search(p, '此搜索将被主动终止')
  await p.locator('#stop').click()
  await expect(p.locator('#total')).toContainText('已停止')
  await p.locator('#kind').selectOption('法律')
  await p.locator('#year').selectOption('2020')
  await search(p, '当事人一方不履行合同义务或者履行合同义务不符合约定的')
  await expect(p.locator('#stop')).toBeHidden({ timeout: 15000 })
  await p.locator('.row').filter({ hasText: '中华人民共和国民法典' }).first().click()
  await expect(p.locator('.law').filter({ hasText: '第五百七十七条' })).toHaveCount(1)
  await expect(p.locator('#total')).not.toContainText('已停止')
}))

test('320 像素下从案例到引用条文、引用案例再逐级返回，目录仍在原处', () => offline(320, async p => {
  await group(p, 'cases')
  await button(p, '指导案例237号').click()
  await p.locator('.row').first().click()
  await expect(p.locator('#detail h2')).toContainText('237号')
  await fits(p)
  await p.locator('.citation').filter({ hasText:'劳动合同法 第七条' }).first().click()
  await expect(p.locator('.law b')).toHaveText('第七条')
  await p.locator('summary').filter({ hasText:'查看引用第七条' }).click()
  await p.locator('.citation').filter({ hasText:'237号' }).first().click()
  await expect(p.locator('#detail h2')).toContainText('237号')
  await button(p, '← 返回原条文').click()
  await expect(p.locator('.law b')).toHaveText('第七条')
  await button(p, '← 返回案例').click()
  await button(p, '← 返回目录').click()
  await expect(p.locator('#term')).toHaveValue('指导案例237号')
  await search(p, '劳动合同法第7条')
  await expect(p.locator('#results')).toContainText('237号')
}))

test('第六十四批指导性案例只归入正确栏目，关联 5 篇，返回后保留批次', () => offline(375, async p => {
  await group(p, 'links')
  await button(p, '第六十四批').click()
  await p.locator('#kind').selectOption('最高检典型案例')
  await expect(p.locator('.row')).toHaveCount(0)
  await p.locator('#kind').selectOption('最高检指导性案例')
  await p.locator('.row').first().click()
  await expect(p.locator('.result-link')).toHaveCount(5)
  await p.locator('.result-link').last().click()
  await expect(p.locator('#detail .prose').first()).toBeVisible()
  await fits(p)
  await button(p, '← 返回发布批次').click()
  await expect(p.locator('.result-link')).toHaveCount(5)
  await button(p, '← 返回目录').click()
  await expect(p.locator('#kind')).toHaveValue('最高检指导性案例')
}))

test('横屏检索保留可操作的结果区域，全库正文检索与两个分类的结果互不覆盖', () => offline(915, async p => {
  for (const [width, height] of [[568,320], [812,375], [915,412], [1024,384]]) {
    await p.setViewportSize({ width, height })
    await fits(p)
    assert.ok(await p.locator('#results').evaluate(el => el.clientHeight >= 112))
  }
  const text = '当事人一方不履行合同义务或者履行合同义务不符合约定的'
  for (const [name, matches] of [['laws',2], ['cases',3]]) {
    await group(p, name)
    await p.locator('#full').check()
    await search(p, text)
    await expect(p.locator('#stop')).toBeHidden({ timeout: 60000 })
    await expect(p.locator('.row')).toHaveCount(matches)
    await expect(p.locator('#detail mark').first()).toHaveText(text)
  }
  await group(p, 'laws')
  await expect(p.locator('.row')).toHaveCount(2)
  await expect(p.locator('#term')).toHaveValue(text)
}))

test('浏览器缺少原生 Base64 解码时仍可检索，坏块提示后重新检索可恢复', () => offline(1100, async p => {
  const block = p.locator('#part2')
  const original = await block.textContent()
  await block.evaluate(el => {
    Object.defineProperty(Uint8Array, 'fromBase64', { value: undefined })
    el.textContent = 'YmFk'
  })
  await p.locator('#full').check()
  const text = '当事人一方不履行合同义务或者履行合同义务不符合约定的'
  await search(p, text)
  await expect(p.locator('#total')).toContainText('正文读取失败', { timeout: 60000 })
  await expect(p.locator('#stop')).toBeHidden()
  await block.evaluate((el, contents) => { el.textContent = contents }, original)
  await p.locator('#full').check()
  await search(p, text)
  await expect(p.locator('#stop')).toBeHidden({ timeout: 60000 })
  await expect(p.locator('.row')).toHaveCount(2)
  await expect(p.locator('#detail mark').first()).toHaveText(text)
}))

test('按机关、标题和收录版本查询，取消草稿或切换分类后保留原筛选', () => offline(375, async p => {
  await search(p, '机关：邯郸 排水')
  await expect(p.locator('#total')).toHaveText('共 1 份资料')
  await expect(p.locator('.row')).toContainText('邯郸市城市排水与污水处理条例')
  await p.locator('#clear').click()
  await p.locator('#advanced').click()
  await expect(p.locator('#issuer option')).toHaveCount(639)
  await p.locator('#issuerKeyword').fill('邯郸')
  await expect(p.locator('#issuer option')).toHaveCount(3)
  await button(p, '应用筛选').click()
  await expect(p.locator('#total')).toHaveText('共 19 份资料')
  await p.locator('#advanced').click()
  await p.locator('#issuer').selectOption('邯郸市人民代表大会常务委员会')
  await p.locator('#titleOnly').check()
  await button(p, '应用筛选').click()
  await expect(p.locator('#total')).toHaveText('共 18 份资料')
  await expect(p.locator('#choices')).toContainText('邯郸市人民代表大会常务委员会 · 只查法规标题')
  await search(p, '人民代表大会常务委员会')
  await expect(p.locator('#total')).toContainText('未找到')
  await search(p, '排水')
  await group(p, 'cases')
  await group(p, 'laws')
  await expect(p.locator('#total')).toHaveText('共 1 份资料')
  await p.locator('#advanced').click()
  await expect(p.locator('#titleOnly')).toBeChecked()
  await p.locator('#resetCriteria').click()
  await p.keyboard.press('Escape')
  await expect(p.locator('#criteria')).toBeHidden()
  await p.locator('#advanced').click()
  await expect(p.locator('#issuer')).toHaveValue('邯郸市人民代表大会常务委员会')
  await button(p, '取消').click()
  await p.locator('#clear').click()
  for (const [value, count] of [['history','706'], ['recent','8,382'], ['future','158']]) {
    await p.locator('#advanced').click()
    await p.locator('#edition').selectOption(value)
    await button(p, '应用筛选').click()
    await expect(p.locator('#total')).toHaveText('共 ' + count + ' 份资料')
  }
}))

test('多条与区间按收录顺序显示并去重，刑法附加条号单独定位', () => offline(1200, async p => {
  await search(p, '民法典577')
  await expect(p.locator('.law b')).toHaveText('第五百七十七条')
  const within = async (text) => {
    await p.getByLabel('在本篇查找').fill(text)
    await button(p, '查找').click()
  }
  await within('５７７-５８０、585、第五百七十九条')
  await expect(p.locator('.law b')).toHaveText(['第五百七十七条','第五百七十八条','第五百七十九条','第五百八十条','第五百八十五条'])
  await within('585至577')
  await expect(p.locator('#detail .note')).toContainText('起止条号')
  await search(p, '刑法第133条之一')
  await expect(p.locator('.law b')).toHaveText('第一百三十三条之一')
  await within('第133条至第134条')
  await expect(p.locator('.law b')).toHaveText(['第一百三十三条','第一百三十三条之一','第一百三十三条之二','第一百三十四条'])
  await within('第一百三十三条之二第一款')
  await expect(p.locator('.law b')).toHaveText('第一百三十三条之二')
}))

test('不同年份按条号并排，唯一相同正文可跨条号查看，窄屏可退出', () => offline(320, async p => {
  await button(p, '公司法').click()
  await p.locator('.row').first().click()
  await p.setViewportSize({width:320,height:568})
  const compare = p.getByLabel('对照版本')
  await compare.selectOption({ index:1 })
  await expect(p.locator('.paired')).toHaveCount(14)
  await expect(p.locator('#detail [role=status]')).toContainText('差异 266 项')
  await button(p, '相同正文见较晚版第十二条').click()
  await expect(p.locator('.paired h3')).toContainText('第十二条')
  await expect(p.locator('.paired .cell')).toHaveCount(2)
  await expect(p.locator('.paired h3')).toBeInViewport()
  await expect(p.locator('.paired .cell').first()).toBeInViewport()
  await fits(p)
  await button(p, '结束对照').click()
  await expect(p.locator('.law b')).toHaveText('第十二条')
  await button(p, '清除').click()
  await p.getByLabel('切换收录版本').selectOption({ index:1 })
  await expect(p.locator('#detail .meta')).toContainText('2018-10-26')
  await compare.selectOption({ index:2 })
  await expect(p.locator('.paired')).toHaveCount(1)
  await expect(p.locator('.paired h3')).toContainText('第一百四十二条')
  await p.getByLabel('只看差异').uncheck()
  await expect(p.locator('#detail [role=status]')).toContainText('匹配 218 项')
  await expect(p.locator('.paired h3').first()).toContainText('正文相同')
  await button(p, '后一组').click()
  await expect(p.locator('.paired h3').first()).toContainText('第十五条')
  await p.locator('#back').click()
  await expect(p.locator('#detail .meta')).toContainText('2023-12-29')
}))

test('指导案例可输入纯编号，七种类别均可查，筛选合计覆盖 284 篇', () => offline(1024, async p => {
  await group(p, 'cases')
  await search(p, '237')
  await expect(p.locator('.row')).toHaveCount(1)
  await expect(p.locator('#detail h2')).toContainText('指导性案例237号')
  await p.locator('#clear').click()
  let total = 0
  for (const name of ['民事','刑事','行政','执行','国家赔偿','海事','调解指引']) {
    await p.locator('#advanced').click()
    await p.locator('#subject').selectOption(name)
    await button(p, '应用筛选').click()
    const count = Number((await p.locator('#total').innerText()).match(/\d+/)[0])
    assert.ok(count > 0)
    total += count
    await expect(p.locator('.row').first()).toContainText(name)
  }
  assert.equal(total, 284)
  await expect(p.locator('.row')).toHaveCount(2)
  await expect(p.locator('#results')).toContainText('291号')
  await expect(p.locator('#results')).toContainText('290号')
  await expect(p.locator('#choices')).toContainText('调解指引')
  await p.locator('#kind').selectOption('最高检指导性案例')
  await expect(p.locator('#total')).toContainText('261')
  await expect(p.locator('#applied')).toBeHidden()
}))

if (compact) {
  test('精简目录不含正文，不发出联网请求，窄屏可以搜索、查看和返回', () => offline(360, async p => {
    await expect(p.locator('script[type="application/octet-stream"]')).toHaveCount(0)
    await expect(p.locator('#fullLabel')).toBeHidden()
    await button(p, '民法典第577条').click()
    await p.locator('.row').first().click()
    await expect(p.locator('#detail')).toContainText('精简目录')
    await expect(p.locator('#detail a').last()).toHaveAttribute('href', /^https:\/\/flk\.npc\.gov\.cn\//)
    await p.locator('#back').click()
    await expect(p.locator('#term')).toHaveValue('民法典第577条')
  }, compact))
}
