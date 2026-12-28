const utf8 = new TextEncoder()
async function key(pass, salt) {
  const material = await crypto.subtle.importKey('raw', utf8.encode(pass), 'PBKDF2', false, ['deriveKey'])
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, hash: 'SHA-256', iterations: 600000 },
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  )
}
export async function seal(data, pass) {
  if (pass.length < 10) throw Error('请至少填写 10 位口令')
  const salt = crypto.getRandomValues(new Uint8Array(16)),
    iv = crypto.getRandomValues(new Uint8Array(12))
  const bytes = utf8.encode(JSON.stringify(data))
  if (bytes.length > 30000000) throw Error('档案超过 30 MB，请拆分材料')
  const payload = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await key(pass, salt), bytes)
  return new Blob(['FZT1', salt, iv, payload])
}
export async function unseal(file, pass) {
  if (file.size > 30000100) throw Error('文件过大')
  const raw = new Uint8Array(await file.arrayBuffer())
  if (new TextDecoder().decode(raw.slice(0, 4)) !== 'FZT1') throw Error('请选择法智通加密档案')
  try {
    const bytes = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: raw.slice(20, 32) },
      await key(pass, raw.slice(4, 20)),
      raw.slice(32),
    )
    return JSON.parse(new TextDecoder().decode(bytes), (k, v) =>
      ['__proto__', 'constructor', 'prototype'].includes(k) ? undefined : v,
    )
  } catch {
    throw Error('口令错误或文件损坏')
  }
}
