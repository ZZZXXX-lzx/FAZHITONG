import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import vm from 'node:vm'
import { regulationSource } from '../pc-portal/src/utils/regulation.js'

const valid = ['https://example.com/law/1?version=2#article10', 'http://example.com/law', ' HTTPS://example.com/原文 ']
const invalid = [
  'javascript:alert(1)', 'data:text/html,test', '//example.com/law', 'https:example.com',
  'https://name:password@example.com/law', 'https://example.com/a b', 'https://example.com/\npath',
  'https://example.com\\evil', 'https://', 'https://example.com:70000/law',
  `https://example.com/${'a'.repeat(2048)}`,
]

test('source links retain their full path while showing the destination host', () => {
  for (const value of valid) {
    assert.equal(regulationSource(value)?.href, value.trim())
    assert.equal(regulationSource(value)?.host, 'example.com')
  }
})

test('missing or unusable source links never become clickable', () => {
  for (const value of [...invalid, null, undefined, '', '   ', {}]) {
    assert.equal(regulationSource(value), null)
  }
})

async function adminPage() {
  const file = await readFile(new URL('../admin/src/views/content/RegulationManage.vue', import.meta.url), 'utf8')
  const source = file.match(/<script setup>([\s\S]*?)<\/script>/)[1]
  const saved = []
  const context = vm.createContext({ URL })
  const mocks = {
    './LibraryUpdates.vue': { default: {} },
    '../../../../shared/ResponsiveTable.vue': { default: {} },
    '@element-plus/icons-vue': { UploadFilled: {} },
    vue: {
      ref: value => ({ value }), reactive: value => value,
      computed: get => ({ get value() { return get() } }), onMounted: () => {}, onBeforeUnmount: () => {},
    },
    'element-plus': { ElMessage: { success() {}, error() {}, warning() {} }, ElMessageBox: {} },
    '@/api': { regulationApi: {
      maintenance: async () => ({ counts: {}, records: { list: [], total: 0 } }),
      create: async payload => saved.push(payload),
      update: async payload => saved.push(payload),
    } },
  }
  const module = new vm.SourceTextModule(`${source}\nexport {
    validateSourceUrl, openRegDialog, submitReg, regForm, regFormRef, regRules
  }`, { context })
  await module.link(name => {
    const exports = mocks[name]
    return new vm.SyntheticModule(Object.keys(exports), function () {
      for (const [key, value] of Object.entries(exports)) this.setExport(key, value)
    }, { context })
  })
  await module.evaluate()
  return { ...module.namespace, saved }
}

test('admin form validates optional HTTP(S) links and rejects unusable destinations', async () => {
  const p = await adminPage()
  for (const value of [...valid, '', ' ']) {
    let error
    p.validateSourceUrl({}, value, e => { error = e })
    assert.equal(error, undefined)
  }
  for (const value of invalid) {
    let error
    p.validateSourceUrl({}, value, e => { error = e })
    assert.ok(error, value)
  }
})

test('admin can create, edit and explicitly clear the source link', async () => {
  const p = await adminPage()
  p.regFormRef.value = { validate: async () => {
    await new Promise((resolve, reject) => p.validateSourceUrl({}, p.regForm.sourceUrl,
      error => error ? reject(error) : resolve()))
  } }
  p.openRegDialog(null)
  assert.equal(p.regForm.status, '')
  p.regForm.title = '测试法规'
  p.regForm.sourceUrl = valid[0]
  await p.submitReg()
  assert.equal(p.saved[0].sourceUrl, valid[0])
  p.openRegDialog({ id: 7, title: '测试法规', sourceUrl: valid[0] })
  assert.equal(p.regForm.sourceUrl, valid[0])
  p.regForm.sourceUrl = ''
  await p.submitReg()
  assert.equal(p.saved[1].id, 7)
  assert.equal(p.saved[1].sourceUrl, '')
  p.regForm.sourceUrl = invalid[0]
  await p.submitReg()
  assert.equal(p.saved.length, 2)
  p.openRegDialog(null)
  assert.equal(p.regForm.sourceUrl, '')
})
