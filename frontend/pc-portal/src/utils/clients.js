export function newerVersion(latest, installed) {
  const valid = s => typeof s === 'string' && /^\d{1,4}\.\d{1,4}\.\d{1,4}$/.test(s)
  if (!valid(latest) || !valid(installed)) return false
  const a = latest.split('.').map(Number), b = installed.split('.').map(Number)
  const index = a.findIndex((part, i) => part !== b[i])
  return index >= 0 && a[index] > b[index]
}

export function gateway(input) {
  try {
    const url = new URL(input.trim())
    if (url.protocol !== 'https:' || url.username || url.password ||
        url.search || url.hash || !/^\/api\/?$/.test(url.pathname) ||
        /^(localhost|127\.|0\.0\.0\.0|\[::1\])/.test(url.hostname)) return ''
    return url.origin + '/api'
  } catch { return '' }
}
