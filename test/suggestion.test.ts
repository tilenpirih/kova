import assert from 'node:assert/strict'
import { Buffer } from 'node:buffer'
import { it } from 'node:test'
import { editLines } from '../server/utils/suggestions.ts'
import { suggestionOf } from '../shared/utils/suggestion.ts'

it('suggestion blocks: the lines, none to delete, absent', () => {
  assert.deepEqual(suggestionOf('Try:\n```suggestion\nconst a = 1\nconst b = 2\n```\nthanks'), ['const a = 1', 'const b = 2'])
  assert.deepEqual(suggestionOf('```suggestion\r\n  indented\r\n```'), ['  indented'])
  assert.deepEqual(suggestionOf('```suggestion\n```'), [])
  assert.deepEqual(suggestionOf('```suggestion\n\n```'), [''])
  assert.equal(suggestionOf('```ts\nconst a = 1\n```'), undefined)
  assert.equal(suggestionOf('no code'), undefined)
})

it('suggested lines go in, and every other byte stays', () => {
  const edit = (file: string | Buffer, ...edits: [first: number, last: number, ...lines: string[]][]) => {
    const out = editLines(Buffer.from(file), edits.map(([first, last, ...lines]) => ({ first, last, lines })))
    return typeof out === 'string' ? out : out.toString('latin1')
  }
  assert.equal(edit('a\nb\nc\n', [2, 2, 'B', 'B2']), 'a\nB\nB2\nc\n')
  assert.equal(edit('a\nb', [2, 2, 'c']), 'a\nc')
  assert.equal(edit('a\r\nb\r\n', [1, 1, 'x', 'y']), 'x\r\ny\r\nb\r\n')
  // Several, in any order: the lines are the old file's.
  assert.equal(edit('a\nb\nc\nd\n', [4, 4, 'D'], [1, 2, 'x', 'y', 'z'], [3, 3]), 'x\ny\nz\nD\n')
  assert.equal(edit('a\nb\nc\n', [1, 2, 'x'], [2, 3, 'y']), 'overlap')
  assert.equal(edit('a\nb\n', [4, 4, 'x']), 'gone')
  assert.equal(edit('č\nb\n', [2, 2, 'š']), Buffer.from('č\nš\n').toString('latin1'))
  // Windows-1250: "č" is one byte there, no letter in UTF-8.
  const old = Buffer.from([0xE8, 0x0A, 0x62, 0x0A])
  assert.equal(edit(old, [2, 2, 'c']), '\xE8\nc\n')
  assert.equal(edit(old, [2, 2, 'š']), 'encoding')
})
