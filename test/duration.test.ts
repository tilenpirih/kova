import assert from 'node:assert/strict'
import { it } from 'node:test'
import { formatDuration, parseDuration, runDuration } from '../shared/utils/duration.ts'

it('reads what people type', () => {
  for (const [text, seconds] of [['1h 30m', 5400], ['1h30', 5400], ['90m', 5400], ['90', 5400], ['1.5h', 5400], ['1,5h', 5400], ['1:30', 5400], ['2h', 7200], ['45m', 2700]] as const)
    assert.equal(parseDuration(text), seconds, text)
  for (const text of ['', 'abc', 'h', '1x', '1:75'])
    assert.equal(parseDuration(text), undefined, text)
})

it('writes it back', () => {
  assert.equal(formatDuration(5400), '1h 30m')
  assert.equal(formatDuration(7200), '2h')
  assert.equal(formatDuration(59), '0m')
  assert.equal(formatDuration(3725, { clock: true }), '1:02:05')
})

it('a CI job\'s time, to the second', () => {
  assert.deepEqual([12, 63, 3720, 0].map(runDuration), ['12s', '1m 3s', '1h 2m', '0s'])
})
