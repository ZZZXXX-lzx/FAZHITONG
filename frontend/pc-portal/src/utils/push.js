const storageKey = 'fzt.push'
export function savedDevice() {
  try { return JSON.parse(localStorage.getItem(storageKey)) } catch { return null }
}
export function saveDevice(info) {
  localStorage.setItem(storageKey,JSON.stringify(info))
}
export async function disconnect(token) {
  const current = savedDevice()
  if (!current) return
  localStorage.removeItem(storageKey)
  const response = fetch('/api/device/subscription', {
    method:'DELETE', keepalive:true, headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
    body:JSON.stringify({id:current.id}),
  }).then(r => r.ok).catch(()=>false)
  const reg = await navigator.serviceWorker?.getRegistration()
  const sub = await reg?.pushManager?.getSubscription()
  const removed = !sub || await sub.unsubscribe()
  if (!removed && !(await response)) throw Error('取消失败')
}
