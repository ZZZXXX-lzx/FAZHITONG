import assert from 'node:assert/strict'
import test from 'node:test'
import { readSearchState, searchQuery, caseSearchReturnPath } from '../pc-portal/src/utils/searchQuery.js'

const fields = { keyword: null, courtLevel: ['HIGH', 'BASE'] }

test('search links round-trip supported filters and page numbers', () => {
  const query = searchQuery({ keyword: '劳动合同', courtLevel: 'HIGH', ignored: 'private' }, 3, fields)
  assert.deepEqual(query, { keyword: '劳动合同', courtLevel: 'HIGH', page: '3' })
  assert.deepEqual(readSearchState(query, fields), { filters: { keyword: '劳动合同', courtLevel: 'HIGH' }, page: 3 })
  assert.deepEqual(searchQuery({}, 1, fields), {})
})

test('malformed route values cannot become filters or unsupported page numbers', () => {
  for (const page of ['0', '-1', '2.5', '2e3', 'Infinity', '2147483648', ['2'], null]) {
    const state = readSearchState({ keyword: ['one', 'two'], courtLevel: 'UNKNOWN', page }, fields)
    assert.deepEqual(state, { filters: {}, page: 1 })
  }
  assert.deepEqual(readSearchState({ keyword: ' 合同 ', courtLevel: ' HIGH ', page: '2' }, fields), {
    filters: { keyword: '合同', courtLevel: 'HIGH' }, page: 2,
  })
})

test('case return links only navigate to the local case-search page', () => {
  assert.equal(caseSearchReturnPath('/cases?keyword=合同&page=2'), '/cases?keyword=合同&page=2')
  assert.equal(caseSearchReturnPath('/cases'), '/cases')
  for (const value of ['https://example.com', '//example.com/cases', '/cases/../users', '/cases-other', ['cases'], null]) {
    assert.equal(caseSearchReturnPath(value), '')
  }
})
