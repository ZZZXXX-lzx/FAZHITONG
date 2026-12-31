import test from 'node:test'
import assert from 'node:assert/strict'
import {fields, compareFields, evidenceChecks} from '../pc-portal/src/views/c/studio/fieldReview.js'
import {preflight} from '../pc-portal/src/views/c/consultation/preflight.js'
import {analysisText} from '../pc-portal/src/views/c/studio/analysis.js'
const compare = (...texts) => compareFields(texts.map((text,i) => ({name:String(i),text})),true).checks
test('金额精度、千分位和万元统一，保留大额尾数',()=>{
  assert.deepEqual(compare('合同总金额：1.2500万元','合同总价款人民币12，500.00元'),[])
  assert.equal(fields('本金3元，借款本金999999999999999.0001万元')[0].value,'9999999999999990001元')
  assert.equal(fields('押金0.0120元')[0].value,'0.012元')
})
test('仅比较相同字段，区分订金、定金与分期款',()=>{
  const rows = compare('订金1万元，首付款5万元，尾款3万元','定金3万元，尾款30,000元，首付款50000元')
  assert.deepEqual(rows.map(x=>x.label).sort(),['定金','订金'].sort())
  assert.ok(rows.every(r=>r.reason==='仅一版识别到'))
})
test('不同日期格式、无效日期和日期区间',()=>{
  assert.deepEqual(compare('付款截止日期2024年02月29日','付款截止日2024-2-29'),[])
  assert.deepEqual(fields('交货日期2026年2月29日；签订日期2026-04-31；生效日期2026/01/01至2026/01/02'),[])
  assert.equal(compare('交货日期2026.1.2','交付日期2026/01/03')[0].reason,'数值不同')
})
test('保留期限单位并区分工作日、自然日和百分比',()=>{
  assert.deepEqual(compare('验收期限7个工作日，年利率5.00％','验收期限7工作日，年利率5%'),[])
  assert.equal(compare('付款期限7个自然日','付款期限7个工作日').length,1)
  assert.equal(compare('违约金比例0.05%','违约金比例0.5%').length,1)
})
test('没有明确单值的表述不提取',()=>{
  assert.deepEqual(fields('押金为-30元。尾款3万元以上。非合同总价500元。首付款100元至200元。质保期两年。'),[])
})
test('多值归组去重并可按原文位置定位',()=>{
  const text='第一期尾款为200元。尾款300元。尾款200元。'
  const [r]=compare(text,'尾款为200元')
  assert.equal(r.reason,'同一来源有多个值')
  assert.equal(r.rows.length,3)
  assert.equal(text.slice(r.rows[1].start,r.rows[1].end),'尾款300元')
})
test('案情和不同证据对照，工作报告保留来源及依据',()=>{
  const s={facts:'保证金300元',files:[{name:'收据',text:'保证金500元',pages:1}]}
  assert.match(analysisText(s),/跨来源差异 · 保证金/)
  assert.deepEqual(evidenceChecks(s.facts,s.files,['收据'])[0].fileIndexes,[0])
  assert.deepEqual(evidenceChecks('',s.files,['收据']),[])
})
test('超出核对上限时保留提示',()=>{
  const data=compareFields([{name:'材料',text:'付款期限1天。'.repeat(250)}])
  assert.equal(data.truncated,true)
})
test('咨询预检遮盖联系方式、证件和邮箱，保留时间与金额',()=>{
  const t=preflight('今年工资8000元，手机+86 138-0000-1234，邮箱test@example.org，证件12345678901234567X')
  assert.equal(t.masked,'今年工资8000元，手机[手机]，邮箱[邮箱]，证件[证件号]')
  assert.equal(t.scene,'劳动争议')
  assert.ok(!t.missing.includes('发生时间'))
})
