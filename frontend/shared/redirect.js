// The login link may come from outside the application. Only follow local route paths.
export function afterLogin(value, fallback = '/') {
  if (typeof value !== 'string' || !/^\/(?!\/)/.test(value)
      || /[\\\u0000-\u001f]/.test(value) || /^\/(?:login|register)(?:[/?#]|$)/.test(value)) return fallback
  return value
}
