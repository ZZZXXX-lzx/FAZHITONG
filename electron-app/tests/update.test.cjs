const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs/promises')
const {tmpdir}=require('node:os')
const {createHash}=require('node:crypto')
const {updateTarget,download} = require('../../frontend/pc-portal/electron/update.cjs')
const target=(v,origin='https://example.org')=>updateTarget('fzt-update://package/'+v,'1.3.4',origin,'win32','x64')
test('升级仅允许新版本及预设 HTTPS 站点',()=>{
  for(const input of ['1.3.4','1.2.88','1.4.0/other','1.3.5?x']) assert.equal(target(input),null)
  assert.equal(target('1.3.5','http://localhost'),null)
  assert.equal(target('1.3.10').url,'https://example.org/downloads/1.3.10/windows.exe')
})
test('安装包通过校验后才落盘为可安装文件，错误时清除临时下载',async()=>{
  const dir=await fs.mkdtemp(tmpdir()+'/update-')
  try {
    const hash=createHash('sha256').update('test').digest('hex')
    const sender=data=>async url=>new Response(url.endsWith('sha256')?hash:data)
    await assert.rejects(download(target('1.4.0'),dir,sender('bad')),/校验/)
    assert.deepEqual(await fs.readdir(dir),[])
    assert.equal(await fs.readFile(await download(target('1.4.0'),dir,sender('test')),'utf8'),'test')
  }finally{await fs.rm(dir,{force:true,recursive:true})}
})
