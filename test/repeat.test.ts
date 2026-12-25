import assert from 'node:assert/strict'
import { it } from 'node:test'
import { nextRepeat } from '../shared/utils/repeat.ts'

it('repeats a day, a week or a month on, past now, keeping the time and (or the month\'s last) day', () => {
  assert.equal(nextRepeat('2026-12-01T09:00:00Z', 'daily', '2026-12-01T09:00:00Z'), '2026-12-02T09:00:00Z')
  assert.equal(nextRepeat('2026-12-01T09:00:00Z', 'weekly', '2026-12-01T09:00:00Z'), '2026-12-08T09:00:00Z')
  // Missed ones are skipped: the first one after now.
  assert.equal(nextRepeat('2026-12-01T09:00:00Z', 'daily', '2026-12-05T10:00:00Z'), '2026-12-06T09:00:00Z')
  assert.equal(nextRepeat('2026-12-01T09:00:00Z', 'weekly', '2026-12-20T00:00:00Z'), '2026-12-22T09:00:00Z')
  // Over the year's end; the 31st in shorter months; and back to the 31st after.
  assert.equal(nextRepeat('2026-12-15T09:00:00Z', 'monthly', '2026-12-15T09:00:00Z'), '2027-01-15T09:00:00Z')
  assert.equal(nextRepeat('2027-01-31T09:00:00Z', 'monthly', '2027-01-31T09:00:00Z'), '2027-02-28T09:00:00Z')
  assert.equal(nextRepeat('2027-01-31T09:00:00Z', 'monthly', '2027-03-01T00:00:00Z'), '2027-03-31T09:00:00Z')
  assert.equal(nextRepeat('2027-01-31T09:00:00Z', 'monthly', '2032-02-29T09:00:00Z'), '2032-03-31T09:00:00Z')
})
