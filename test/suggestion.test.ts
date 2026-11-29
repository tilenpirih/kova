import assert from 'node:assert/strict'
import { it } from 'node:test'
import { suggestionOf } from '../shared/utils/suggestion.ts'

it('suggestion blocks: the lines, none to delete, absent', () => {
  assert.deepEqual(suggestionOf('Try:\n```suggestion\nconst a = 1\nconst b = 2\n```\nthanks'), ['const a = 1', 'const b = 2'])
  assert.deepEqual(suggestionOf('```suggestion\r\n  indented\r\n```'), ['  indented'])
  assert.deepEqual(suggestionOf('```suggestion\n```'), [])
  assert.deepEqual(suggestionOf('```suggestion\n\n```'), [''])
  assert.equal(suggestionOf('```ts\nconst a = 1\n```'), undefined)
  assert.equal(suggestionOf('no code'), undefined)
})
