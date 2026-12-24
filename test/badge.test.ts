import assert from 'node:assert/strict'
import { it } from 'node:test'
import { badge } from '../server/utils/badge.ts'

it('a badge: its words, nothing of theirs as markup', () => {
  const svg = badge('CI & <script>"x"\u0007', 'passing', 'good')
  assert.match(svg, /aria-label="CI &#38; &#60;script&#62;&#34;x&#34; : passing"/)
  assert.ok(!svg.includes('<script') && !svg.includes('\u0007'))
  assert.match(svg, />passing<\/text>/)
  assert.ok(Number(/width="(\d+)"/.exec(badge('x'.repeat(5000), 'failing', 'bad'))![1]) < 520)
})
