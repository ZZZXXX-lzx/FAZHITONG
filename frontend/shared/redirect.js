// The login link may come from outside the application. Only follow local route paths.
export function localPath(value) {
  return typeof value === 'string' && /^\/(?!\/)/.test(value) && !/[\\\u0000-\u001f]/.test(value)
}

export function afterLogin(value, fallback = '/') {
  return localPath(value) && !/^\/(?:login|register)(?:[/?#]|$)/i.test(value) ? value : fallback
}
