import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, it } from 'node:test'
import { readLog, writeLog } from '../server/utils/jobLog.ts'

const dir = mkdtempSync(join(tmpdir(), 'kova-log-'))
after(() => rmSync(dir, { recursive: true, force: true }))
const rows = (from: number, to: number, long = 0) => Array.from({ length: to - from }, (_, i) => ({ time: 'T', content: `line ${from + i} č${'x'.repeat(long)}` }))

it('a log goes out a piece at a time, from a line or from where the last piece ended', async () => {
  const file = join(dir, 'a/1.log')
  assert.deepEqual(await readLog(file, 0), { lines: [], at: 0 })
  await writeLog(file, rows(0, 5000, 300))
  await writeLog(file, rows(5000, 5010))
  const got: string[] = []
  let at: number | undefined
  let pieces = 0
  for (;;) {
    const piece = await readLog(file, got.length, at)
    // Without `at`, the same lines are found by counting.
    assert.deepEqual(await readLog(file, got.length), piece)
    if (!piece.lines.length)
      break
    pieces++
    got.push(...piece.lines.map(l => l.text))
    at = piece.at
  }
  assert.ok(pieces > 2)
  assert.deepEqual(got.map(l => Number(l.split(' ')[1])), Array.from({ length: 5010 }, (_, i) => i))
  assert.deepEqual((await readLog(file, 5009)).lines, [{ time: 'T', text: 'line 5009 č' }])
  assert.deepEqual((await readLog(file, 6000)).lines, [])
  // What's written meanwhile comes next.
  await writeLog(file, [{ time: 'T', content: 'two\nlines' }])
  assert.deepEqual((await readLog(file, 5010, at)).lines, [{ time: 'T', text: 'two lines' }])
})

it('one line longer than a piece comes whole, and an empty one is a line', async () => {
  const file = join(dir, '2.log')
  await writeLog(file, [{ time: 'T', content: 'y'.repeat(1_500_000) }, { time: 'T', content: '' }])
  const { lines } = await readLog(file, 0)
  assert.deepEqual(lines.map(l => l.text.length), [1_500_000, 0])
})

it('a log without end is kept up to a point, and says so', async () => {
  const file = join(dir, '3.log')
  for (let i = 0; i < 5; i++)
    await writeLog(file, rows(i, i + 1), 30)
  const text = readFileSync(file, 'utf8')
  assert.equal(text.split('\n').length, 5)
  assert.match(text, /line 2 č\nT\t::warning::The log is too long/)
})
