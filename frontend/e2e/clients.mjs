// Run after npm run mobile:setup and the local gateway have started.
import { chromium, webkit, firefox } from 'playwright'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { existsSync } from 'node:fs'

const root = new URL('../pc-portal/dist/mobile/', import.meta.url)
for (const engine of [chromium, webkit, firefox]) {
  const browser = await engine.launch(engine === chromium ? {channel:'chrome'} : {})
  try {
    const page = await browser.newPage({viewport:{width:375,height:812},hasTouch:true})
    const errors = []
    page.on('pageerror', error => errors.push(error.message))
    page.setDefaultTimeout(10000)
    await page.route('**/*', async route => {
      const url = new URL(route.request().url())
      if (url.origin === 'https://localhost') {
        const file = fileURLToPath(new URL('.' + url.pathname,root))
        return route.fulfill({path: url.pathname !== '/' && existsSync(file) ? file : fileURLToPath(new URL('index.html',root))})
      }
      if (url.origin !== 'https://gateway.test' || !url.pathname.startsWith('/api/')) return route.abort()
      const response = await page.request.get('http://127.0.0.1:3000'+url.pathname+url.search)
      const body = await response.json()
      if (url.pathname === '/api/user/system-config') {
        assert.equal(body.code, 0)
        body.data.client_version = '1.3.10'
      }
      await route.fulfill({json:body,headers:{'access-control-allow-origin':'https://localhost'}})
    })
    await page.goto('https://localhost/mine')
    const input = page.locator('input[type=url]')
    await input.fill('http://gateway.test/api')
    await page.getByText('检查并连接').click()
    await page.getByText('请输入手机可访问', {exact:false}).waitFor()
    await input.fill('https://gateway.test/api')
    await page.getByText('检查并连接').click()
    await page.getByText('开启应用锁').waitFor()
    await page.getByText(/1.3.10 已发布/).waitFor()
    await page.getByRole('button',{name:'知道了'}).click()
    await page.locator('.version-note').waitFor({state:'detached'})
    await page.reload()
    await page.getByText('开启本机提醒').waitFor()
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
    await page.goto('https://localhost/studio?tab=files')
    for (const label of ['拍照识别','拍照归档']) {
      const camera = page.getByLabel(label, {exact:true})
      await camera.waitFor({state:'attached'})
      assert.equal(await camera.getAttribute('capture'),'environment')
    }
    assert.deepEqual(errors, [])
    console.log(engine.name(), 'gateway, version, device options, capture OK')
  } finally { await browser.close() }
}
