import assert from 'node:assert/strict'
import { it } from 'node:test'
import { parseDay, parseTime } from '../shared/utils/typedDate.ts'

it('reads a typed day in the user\'s format', () => {
  assert.equal(parseDay('1.12.2026', 'DD.MM.YYYY'), '2026-12-01')
  assert.equal(parseDay('2026-12-01', 'YYYY-MM-DD'), '2026-12-01')
  assert.equal(parseDay('12/01/2026', 'MM/DD/YYYY'), '2026-12-01')
  assert.equal(parseDay('01/12/2026', 'DD/MM/YYYY'), '2026-12-01')
  for (const text of ['', '31.2.2026', '1.12', '1.13.2026', 'abc', '1.12.26'])
    assert.equal(parseDay(text, 'DD.MM.YYYY'), undefined, text)
})

it('reads a typed time', () => {
  for (const [text, time] of [['9', '09:00'], ['930', '09:30'], ['9:30', '09:30'], ['9.30', '09:30'], ['21:30', '21:30'], ['9:30 pm', '21:30'], ['12 am', '00:00'], ['12:15 PM', '12:15'], ['0:05', '00:05']] as const)
    assert.equal(parseTime(text), time, text)
  for (const text of ['', '24:00', '9:60', '13 pm', 'abc', '9:3'])
    assert.equal(parseTime(text), undefined, text)
})
