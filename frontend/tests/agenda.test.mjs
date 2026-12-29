import test from 'node:test'
import assert from 'node:assert/strict'
import {
  agendaLink, agendaQuery, agendaViews, backToAgenda, dayLabel, kindsFor, monthCells, readAgenda, shiftMonth,
} from '../pc-portal/src/utils/agenda.js'

test('月历以周一开头，闰年、跨年和极端月份不受浏览器时区影响', () => {
  const leap = monthCells('2024-02')
  assert.equal(leap.length, 35)
  assert.deepEqual(leap.slice(0, 3), [null, null, null])
  assert.equal(leap[3].number, 1)
  assert.equal(leap[31].date, '2024-02-29')
  assert.equal(dayLabel(leap[31].date), '2月29日 周四')
  assert.equal(monthCells('2021-02').length, 28)
  assert.equal(monthCells('2026-03').length, 42)
  assert.equal(shiftMonth('2026-12', 1), '2027-01')
  assert.equal(shiftMonth('2026-01', -1), '2025-12')
  assert.equal(shiftMonth('1000-01', -1), null)
  assert.equal(shiftMonth('9999-12', 1), null)
})

test('日历按来源汇总同一天的记录，忽略其他月份', () => {
  const cells = monthCells('2026-12', [
    { date: '2026-12-01', kind: 'EVENT', count: 3 },
    { date: '2026-12-01', kind: 'TASK', count: 8 },
    { date: '2027-01-01', kind: 'EVENT', count: 2 },
  ])
  assert.deepEqual(cells[1], { date: '2026-12-01', number: 1, total: 11, kinds: ['EVENT', 'TASK'] })
  assert.equal(cells[2].total, 0)
  assert.equal(cells.filter(item => item?.total).length, 1)
})

test('日程关联范围非法时禁止默认展开全部记录', () => {
  for (const query of [{ caseId: '0' }, { caseId: ['1'] }, { caseId: '1', contractId: '3' },
    { contractId: '9007199254740993' }, { contractId: null }, { caseId: '-1' }]) {
    assert.equal(readAgenda(query, 'ADMIN', '2026-12-31'), null)
  }
  assert.equal(readAgenda({ caseId: '1' }, 'ENTERPRISE', '2026-12-31'), null)
  assert.equal(readAgenda({ contractId: '1' }, 'LAWYER', '2026-12-31'), null)
  assert.equal(readAgenda({ caseId: '1' }, 'USER', '2026-12-31'), null)
  assert.deepEqual(kindsFor('ADMIN', { caseId: 1 }), ['ALL', 'EVENT', 'TASK'])
  assert.deepEqual(kindsFor('ENTERPRISE', { contractId: 2 }), ['ALL', 'EVENT', 'OBLIGATION', 'CONTRACT'])
})

test('角色与所选来源限定视图，待办独有未定日期，过期的合同不算逾期待办', () => {
  assert.deepEqual(agendaViews(kindsFor('LAWYER'), 'TASK'), ['MONTH', 'WEEK', 'OVERDUE', 'UNDATED'])
  assert.deepEqual(agendaViews(kindsFor('LAWYER'), 'EVENT'), ['MONTH', 'WEEK'])
  assert.deepEqual(agendaViews(kindsFor('ENTERPRISE'), 'ALL'), ['MONTH', 'WEEK', 'OVERDUE', 'UNDATED'])
  assert.deepEqual(agendaViews(kindsFor('ENTERPRISE'), 'CONTRACT'), ['MONTH', 'WEEK'])
  assert.deepEqual(readAgenda({ view: 'UNDATED', kind: 'TASK' }, 'USER', '2026-12-31').filters,
    { month: '2026-12', kind: 'ALL', view: 'MONTH' })
})

test('无效日期、跨月的选中日和异常页码恢复安全的月份和页码', () => {
  const parse = query => readAgenda(query, 'LAWYER', '2026-12-31')
  for (const day of ['2026-13-01', '2026-12-00', '2026-12-32', '2027-01-01', ['2026-12-30']]) {
    assert.deepEqual(parse({ day, month: '2026-13', page: '2147483648' }),
      { page: 1, filters: { view: 'MONTH', kind: 'ALL', month: '2026-12' } })
  }
  assert.equal(parse({ month: '2023-02', day: '2023-02-29' }).filters.view, 'MONTH')
  assert.equal(parse({ month: '2024-02', day: '2024-02-29' }).filters.view, 'DAY')
})

test('往返案件和台账时保留日期、来源和分页，剔除私密搜索词与任意地址', () => {
  const query = agendaQuery({ month: '2027-01', view: 'DAY', day: '2027-01-04', contractId: 5,
    kind: 'OBLIGATION', keyword: '内部名称', note: '内部备注' }, 3)
  assert.deepEqual(query, { month: '2027-01', day: '2027-01-04', contractId: '5', kind: 'OBLIGATION', page: '3' })
  const link = agendaLink({ kind: 'OBLIGATION', id: 72, contractId: 5 }, query)
  assert.deepEqual(link, { name: 'ContractDetail', params: { id: 5 }, query: { ...query, from: 'agenda', plan: '72' } })
  assert.deepEqual(backToAgenda({ ...link.query, redirect: 'https://invalid.example', keyword: '内部名称' }), { name: 'Agenda', query })
  assert.deepEqual(agendaLink({ kind: 'IP', id: 8 }, {}), { name: 'EnterpriseIp', query: { from: 'agenda', recordId: '8' } })
  assert.deepEqual(agendaLink({ kind: 'EVENT', caseId: 4 }, {}), { name: 'CaseWorkspace', params: { id: 4 }, query: { from: 'agenda' } })
  assert.equal(agendaLink({ kind: 'EVENT', id: 2 }, {}), null)
  assert.deepEqual(backToAgenda({ month: 'wrong', redirect: '/admin' }), { name: 'Agenda', query: {} })
})

test('各账号通过团队任务回到对应日程，独立案件和合同不混入同号团队任务', () => {
  for (const role of ['USER', 'LAWYER', 'ENTERPRISE', 'ADMIN']) {
    assert.deepEqual(agendaViews(kindsFor(role), 'BOARD'), ['MONTH', 'WEEK', 'OVERDUE', 'UNDATED'])
    assert.ok(!kindsFor(role, { caseId: 57 }).includes('BOARD'))
    assert.ok(!kindsFor(role, { contractId: 57 }).includes('BOARD'))
    const query = { kind: 'BOARD', view: 'UNDATED', month: '2026-12', page: '2' }
    const target = agendaLink({ id: 34, title: '隐藏', linkedTitle: '私密', kind: 'BOARD' }, query)
    assert.deepEqual(target, { name: 'Studio', query: { ...query, from: 'agenda', task: '34', tab: 'board' } })
    assert.deepEqual(backToAgenda(target.query), { name: 'Agenda', query })
  }
})
