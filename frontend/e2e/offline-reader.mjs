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
    await expect(page.locator('#total')).toHaveText('共 9,332 份资料')
    await action(page)
    await fits(page)
    assert.deepEqual(errors, [])
  } finally {
    await page.close()
  }
}

test('断网目录分列 9,332 份法规资料、6,193 个公开案例和 6,939 条索引，切换时保留筛选', () => offline(1366, async p => {
  await button(p, '收录说明').click()
  await expect(p.locator('#coverage')).toContainText('385,347 条编号正文')
  if (await p.locator('#change option[value=new]').count()) {
    await expect(p.locator('#coverage')).toContainText('基准资料包（9,300 份法规、6,176 个公开案例）')
    await expect(p.locator('#coverage')).toContainText('新增 32 份法规、17 个公开案例和 2 条索引')
  }
  await button(p, '知道了').click()
  await p.locator('#next').click()
  await expect(p.locator('#page')).toHaveValue('2')
  await p.locator('#kind').selectOption('地方性法规')
  await expect(p.locator('#total')).toHaveText('共 6,984 份资料')
  await group(p, 'cases')
  await expect(p.locator('#total')).toHaveText('共 6,193 个案例')
  await group(p, 'links')
  await expect(p.locator('#total')).toHaveText('共 6,939 条原文')
  await p.locator('#change').selectOption('batches')
  await expect(p.locator('#total')).toHaveText('共 1,153 条原文')
  await group(p, 'laws')
  await expect(p.locator('#kind')).toHaveValue('地方性法规')
  await expect(p.locator('#total')).toHaveText('共 6,984 份资料')
}))

test('v1.2.3 补录法规可按条号查阅，已收专题索引与待复核区分展示', () => offline(1280, async p => {
  await search(p, '中华人民共和国宪法（1982年）')
  await p.locator('#results button').filter({ hasText: '中华人民共和国宪法（1982年）' }).first().click()
  await expect(p.locator('#detail [role=status]')).toContainText('共 138 条')
  await search(p, '刑事诉讼法 解释')
  await p.locator('#results button').filter({ hasText: '最高人民法院关于适用《中华人民共和国刑事诉讼法》的解释' }).first().click()
  await expect(p.locator('#detail .meta')).toContainText('2021-01-26')
  await expect(p.locator('#detail [role=status]')).toContainText('共 655 条')
  await group(p, 'links')
  await search(p, '司法改革 案例选编')
  await p.locator('#results button').filter({ hasText: '人民法院司法改革案例选编（十一）' }).first().click()
  await expect(p.locator('#detail')).toContainText('法院实务专题')
  await expect(p.locator('#detail')).not.toContainText('待复核')
}))

test('离线查阅旧版 Word 末条、自动编号及附件整篇通知', () => offline(1180, async p => {
  for (const [name, no, text] of [
    ['人民检察院刑事诉讼规则', '684', '施行'],
    ['安徽省社会科学普及条例', '4', '坚持党的领导'],
    ['滨州市住宅物业管理条例', '8', '首次业主大会'],
  ]) {
    await search(p, name)
    await p.locator('#results button').filter({ hasText: name }).first().click()
    await p.getByLabel('在本篇查找').fill(no)
    await button(p, '查找').click()
    await expect(p.locator('.law')).toContainText(text)
  }
  await search(p, '关于执行我国加入的')
  await p.locator('#results button').filter({ hasText: '外国仲裁裁决公约' }).first().click()
  await expect(p.locator('#detail')).toContainText('本通知引用的')
}))

test('程序法与解释各按自己的条号定位，无对应条号时可选择转向解释', () => offline(1180, async p => {
  await search(p, '刑事诉讼法第655条')
  await expect(p.locator('#total')).toContainText('未找到')
  await button(p, '查找刑诉法解释第655条').click()
  await expect(p.locator('#total')).toHaveText('共 1 份资料')
  await expect(p.locator('.law b')).toHaveText('第六百五十五条')
  await expect(p.locator('#kind')).toHaveValue('司法解释')
  await search(p, '民诉法解释47')
  await expect(p.locator('#total')).toHaveText('共 3 份资料')
  await search(p, '行诉法司法解释第163条')
  await expect(p.locator('.law b')).toHaveText('第一百六十三条')
  await search(p, '最高人民法院关于适用《中华人民共和国刑事诉讼法》的解释第655条')
  await expect(p.locator('.law b')).toHaveText('第六百五十五条')
  await p.locator('#kind').selectOption('法律')
  await search(p, '刑诉法第1条')
  await expect(p.locator('#total')).toHaveText('共 2 份资料')
  await search(p, '刑诉法第656条')
  await expect(p.locator('#results button')).toHaveCount(0)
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
    await expect(p.locator('#total')).toHaveText('共 32 份资料')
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
  for (const [value, count] of [['history','706'], ['recent','8,626'], ['future','181']]) {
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

test('断网筛选 22 个专题批次，按实务正文、案名和案号定位并在批内查找', () => offline(375, async p => {
  await group(p, 'links')
  await p.locator('#change').selectOption('practice')
  await expect(p.locator('#total')).toHaveText('共 16 条原文')
  await search(p, '金融借贷 漳浦')
  await expect(p.locator('#total')).toHaveText('共 1 条原文')
  await p.locator('#results button').first().click()
  await expect(p.locator('#detail h3')).toHaveText('法院实务专题 · 5 项')
  const field = p.getByLabel('在本批专题中查找')
  await expect(field).toHaveValue('漳浦')
  await expect(p.locator('.topic-body').first()).toContainText('漳浦县')
  await field.fill('不存在的专题关键词')
  await expect(p.locator('.topic-find [role=status]')).toHaveText('匹配 0 项')
  await field.clear()
  await expect(p.locator('.topic-list details')).toHaveCount(5)
  await p.locator('.topic-list summary').nth(1).click()
  await expect(p.locator('.topic-list .topic-body').nth(1)).toBeVisible()
  await fits(p)
  await p.locator('#back').click()
  await search(p, '')
  await p.locator('#change').selectOption('ip')
  await expect(p.locator('#total')).toHaveText('共 6 条原文')
  await search(p, '淋浴喷头')
  await p.locator('#results button').filter({ hasText: '十大知识产权案件' }).click()
  await expect(p.locator('#detail h3')).toHaveText('知识产权专题 · 10 项')
  await expect(p.locator('.topic-list')).toContainText('民提字第23号')
  await field.fill('假冒调味品')
  await expect(p.locator('.topic-list')).toContainText('第 10 项')
  await p.locator('#back').click()
  await search(p, '')
  await p.locator('#change').selectOption('original')
  await expect(p.locator('#total')).toHaveText('共 8 条原文')
  await p.locator('#change').selectOption('listed')
  await expect(p.locator('#total')).toHaveText('共 5,786 条原文')
}))

test('新增案例与办理进展可读，不把办理进展列为裁判结果', () => offline(1230, async p => {
  await group(p, 'cases')
  if (await p.locator('#change option[value=new]').count()) {
    await p.locator('#change').selectOption('new')
    await expect(p.locator('#total')).toHaveText('共 17 个案例')
  }
  await group(p, 'links')
  await search(p, '加强侦查监督')
  await p.locator('#results button').filter({ hasText: '加强侦查监督典型案例' }).first().click()
  await expect(p.locator('#detail .result-link')).toHaveCount(13)
  await p.locator('#detail .result-link').first().click()
  await expect(p.locator('#detail')).toContainText('发布时的办理进展')
  await expect(p.locator('#detail h3').filter({ hasText: '裁判结果' })).toHaveCount(0)
}))

test('精简目录保留专题数量与离线阅读提示', { skip: !compact }, () => offline(1220, async p => {
  await group(p, 'links')
  await search(p, '2015年中国法院十大知识产权案件')
  await expect(p.locator('#detail h3')).toHaveText('知识产权专题 · 10 项')
  await expect(p.locator('#detail')).toContainText('请在完整离线资料库查阅')
  await expect(p.locator('#detail')).not.toContainText('待复核')
}, compact))

for (const [width, source] of [[320, file], [1280, compact]]) {
  test('待核法规与正文分开检索，按原因和来源导出 ' + width, { skip: !source }, () => offline(width, async p => {
    await search(p, width === 320 ? '阜阳市停车场建设与管理条例第十条' : '阜阳市停车场建设与管理条例')
    await button(p, '查看待核法规').click()
    await expect(p.locator('#total')).toHaveText('共 1 项待核法规')
    await p.locator('#results button').first().click()
    await expect(p.locator('#detail')).toContainText('本版本未收录正文')
    await expect(p.locator('#detail a')).toHaveAttribute('href', /^https:\/\/flk\.npc\.gov\.cn\//)
    await fits(p)
    await group(p, 'laws')
    await group(p, 'reviews')
    await search(p, '')
    await expect(p.locator('#total')).toHaveText('共 23 项待核法规')
    await p.locator('#change').selectOption('旧版 Word')
    await expect(p.locator('#total')).toHaveText('共 6 项待核法规')
    await p.locator('#kind').selectOption('地方性法规')
    await expect(p.locator('#total')).toHaveText('共 5 项待核法规')
    const wait = p.waitForEvent('download')
    await p.locator('#download').click()
    const parts = []
    for await (const part of await (await wait).createReadStream()) parts.push(part)
    const rows = Buffer.concat(parts).toString('utf8').split('\r\n')
    assert.equal(rows.length, 6)
    assert.ok(rows[0].includes('复核原因') && rows.slice(1).every(row => row.includes('旧版 Word')))
  }, source))
}

test('本版新增法规可叠加施行日期筛选，整篇资料可读', () => offline(1120, async p => {
  await search(p, '福建省禁止中小学幼儿园学生携带手机进入课堂的规定')
  await p.locator('#results button').first().click()
  await expect(p.locator('#detail')).toContainText('手机')
  await expect(p.locator('#detail')).toContainText('2022-09-01')
  await search(p, '')
  if (await p.locator('#change option[value=new]').count()) {
    await p.locator('#change').selectOption('new')
    await p.locator('#advanced').click()
    await p.locator('#edition').selectOption('future')
    await button(p, '应用筛选').click()
    await expect(p.locator('#total')).toHaveText('共 10 份资料')
    await p.locator('#results button').filter({ hasText: '普洱市城市绿化管理条例' }).click()
    await expect(p.locator('#detail')).toContainText('2027-03-12')
    await expect(p.locator('#detail [role=status]')).toContainText('共 23 条')
  }
}))
