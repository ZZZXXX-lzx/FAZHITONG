import {test} from 'node:test'
import assert from 'node:assert/strict'
import {gateway, newerVersion} from '../pc-portal/src/utils/clients.js'

test('手机只绑定无身份信息的 HTTPS 网关', () => {
  assert.equal(gateway(' https://api.example.org:8443/api/ '), 'https://api.example.org:8443/api')
  for (const url of [null, 'http://a/api','https://localhost/api','https://127.0.0.1/api',
    'https://foo:bar@a/api','https://a/api?x','https://a/api#x','https://a/']) {
    assert.equal(gateway(url), '')
  }
})
test('客户端按三段数字比较，忽略无效或相同版本', () => {
  for (const v of ['1.3.10','1.4.0','2.0.0']) assert.ok(newerVersion(v,'1.3.3'))
  for (const v of [undefined, '', '1.3.3', '1.2.99','1.4','<b>','2.0.0-beta']) assert.ok(!newerVersion(v,'1.3.3'))
})
