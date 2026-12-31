import { gateway } from './utils/clients'
import { App } from '@capacitor/app'
import { BiometricAuth } from '@aparajita/capacitor-biometric-auth'
import './mobile.css'

export async function authenticate() {
  const info = await BiometricAuth.checkBiometry()
  if (!info.isAvailable && !info.deviceIsSecure) throw Error('未设置设备锁')
  await BiometricAuth.authenticate({
    reason: '验证身份以访问法智通', androidTitle: '解锁法智通', allowDeviceCredential: true,
  })
}

function setup() {
  return new Promise(resolve => {
    const root = document.querySelector('#app')
    root.innerHTML = `<form class="native-panel">
      <img src="/favicon.svg" width="56" alt=""><h1>连接法智通</h1>
      <p>请向管理员核实服务地址。账号、文书及案件数据将发送到此服务器，绑定后需清除应用数据才能切换。</p>
      <label>HTTPS 网关<input required type="url" placeholder="https://域名/api" autocomplete="off"></label>
      <button>检查并连接</button><p role="alert"></p></form>`
    const form = root.querySelector('form'), button = form.querySelector('button')
    form.onsubmit = async event => {
      event.preventDefault()
      const address = gateway(form.querySelector('input').value)
      const note = form.querySelector('[role=alert]')
      if (!address) { note.textContent = '请输入手机可访问的 HTTPS 地址，以 /api 结尾'; return }
      button.disabled = true
      const controller = new AbortController()
      const timer = setTimeout(() => controller.abort(), 10000)
      try {
        const response = await fetch(address + '/user/system-config', {
          redirect: 'error', credentials: 'omit', signal: controller.signal,
        })
        if (!response.ok || (await response.json()).code !== 0) throw Error()
        localStorage.setItem('nativeGateway', address)
        resolve()
      } catch {
        note.textContent = '连接失败，请检查地址、网络、证书和网关跨域设置。'
      } finally { clearTimeout(timer); button.disabled = false }
    }
  })
}

export async function startMobile() {
  if (import.meta.env.VITE_API_BASE === 'setup' && !gateway(localStorage.getItem('nativeGateway'))) {
    if (localStorage.getItem('token')) throw Error('已有登录信息，请清除应用数据后重新绑定')
    await setup()
  }
  const cover = document.createElement('dialog')
  cover.className = 'native-panel'
  cover.innerHTML = '<h2>法智通已锁定</h2><button>验证并解锁</button><p role="status"></p>'
  document.body.append(cover)
  cover.oncancel = event => event.preventDefault()
  function lock() {
    if (!cover.open && localStorage.getItem('deviceLock') === 'on') cover.showModal()
  }
  cover.querySelector('button').onclick = async event => {
    const button = event.currentTarget
    button.disabled = true
    try {
      await authenticate()
      cover.querySelector('p').textContent = ''
      cover.close()
    } catch { cover.querySelector('p').textContent = '未能验证，请重试' }
    finally { button.disabled = false }
  }
  await App.addListener('pause', lock)
  lock()
  if (cover.open) await new Promise(resolve => cover.addEventListener('close', resolve, { once: true }))
}
