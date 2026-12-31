const fs = require('node:fs/promises')
const path = require('node:path')
const { createHash } = require('node:crypto')

function updateTarget(address, current, origin, platform, arch) {
  const version = /^fzt-update:\/\/package\/(\d{1,4}\.\d{1,4}\.\d{1,4})$/.exec(address)?.[1]
  if (!version || !/^\d+\.\d+\.\d+$/.test(current)) return null
  const a = version.split('.').map(Number), b = current.split('.').map(Number)
  const i = a.findIndex((n,j) => n !== b[j])
  const file = { 'darwin-arm64':'mac.dmg', 'win32-x64':'windows.exe' }[platform+'-'+arch]
  if (!file || i < 0 || a[i] < b[i] || !origin.startsWith('https://') || new URL(origin).origin !== origin) return null
  return {version, url:origin+'/downloads/'+version+'/'+file, name:'法智通-'+version+'-'+file}
}

async function download(target, folder, request = fetch) {
  const options = {redirect:'error',signal:AbortSignal.timeout(300000)}
  const sum = await request(target.url+'.sha256', options)
  if (!sum.ok) throw Error('缺少校验文件')
  const hash = (await sum.text()).trim()
  if (!/^[a-f0-9]{64}$/.test(hash)) throw Error('校验文件无效')
  const response = await request(target.url, options)
  if (!response.ok) throw Error('安装包不可用')
  const dir = await fs.mkdtemp(path.join(folder,'FZT-'))
  const filename = path.join(dir,target.name)
  try {
    const digest = createHash('sha256')
    let size = 0
    const out = await fs.open(filename+'.part','wx',0o600)
    try {
      for await (const bytes of response.body) {
        size += bytes.length
        if (size > 512*1024*1024) throw Error('安装包过大')
        await out.writeFile(bytes)
        digest.update(bytes)
      }
    } finally { await out.close() }
    if (!size || digest.digest('hex') !== hash) throw Error('安装包校验失败')
    await fs.rename(filename+'.part',filename)
    return filename
  } catch (error) {
    await fs.rm(dir,{recursive:true,force:true})
    throw error
  }
}
module.exports = {updateTarget,download}
