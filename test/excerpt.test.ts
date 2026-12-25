import assert from 'node:assert/strict'
import { it } from 'node:test'
import { excerpt } from '../shared/utils/excerpt.ts'

it('markdown as a line of plain words', () => {
  for (const [markdown, text] of [
    ['Good catch, and `aria-pressed` with it.', 'Good catch, and aria-pressed with it.'],
    ['Both, as you said:\n```suggestion\n  <button aria-label="x">\n```', 'Both, as you said:'],
    ['```suggestion\nonly()\n```', ''],
    ['> what do you\n> think?\n\n**Yes**, see [the docs](https://x/y).', 'Yes, see the docs.'],
    ['# Plan\n\n- [ ] first\n- [x] second\n1. third', 'Plan first second third'],
    ['![screenshot](/uploads/a.webp)\nLooks off', 'Looks off'],
    ['~~~\ncode, never closed', ''],
    ['snake_case and 2 * 3 stay', 'snake_case and 2 * 3 stay'],
  ] as const)
    assert.equal(excerpt(markdown), text, markdown)
  assert.equal(excerpt('one two three', 7), 'one two…')
  assert.equal(excerpt('one 🙂 two', 5), 'one…')
})

it('a lot of brackets takes no time', () => {
  const start = performance.now()
  for (const nasty of ['['.repeat(100_000), '![](('.repeat(50_000), `${' '.repeat(100_000)}x`, '#'.repeat(100_000)])
    excerpt(nasty)
  assert.ok(performance.now() - start < 200)
})
