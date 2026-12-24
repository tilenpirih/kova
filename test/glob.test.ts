import type { Piece } from '../server/utils/glob.ts'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { ownersOf, parseCodeOwners } from '../server/utils/codeOwners.ts'
import { matchesPattern } from '../server/utils/git.ts'
import { ANYTHING, char, FOLDERS, IN_NAME, INSIDE, matcher, maybe, ONE_IN_NAME, oneOf, repeated } from '../server/utils/glob.ts'
import { filterPattern } from '../server/utils/workflows.ts'

test('patterns match what the same regular expression would', () => {
  // The same numbers every run.
  let seed = 7
  const pick = <T>(from: T[]) => from[(seed = seed * 48271 % 2147483647) % from.length]!
  const some = (most: number) => Array.from({ length: 1 + pick([...Array.from({ length: most }).keys()]) })
  const pieces = [ANYTHING, IN_NAME, IN_NAME, ONE_IN_NAME, FOLDERS, FOLDERS, INSIDE, char('a'), char('b'), char('/'), char('.'), maybe(char('a')), repeated(char('a')), repeated(maybe(char('b'))), maybe(repeated(char('b'))), repeated(oneOf('[ab]')), maybe(FOLDERS), repeated(IN_NAME)]
  const source = (p: Piece) => `(?:${p.steps.map(s => s.source + (s.many ? '*' : '')).join('')})${p.optional ? '?' : ''}`
  let hits = 0
  for (let n = 0; n < 4000; n++) {
    const list = some(8).map(() => pick(pieces))
    const same = new RegExp(`^${list.map(source).join('')}$`, 's')
    const pattern = matcher(list)
    for (let m = 0; m < 12; m++) {
      const text = some(9).map(() => pick(['a', 'b', '/', '.', 'a'])).join('')
      const hit = same.test(text)
      assert.equal(pattern.test(text), hit, `${same} on ${text}`)
      hits += Number(hit)
    }
  }
  assert.ok(hits > 5000, `${hits} matched: enough to mean something`)
})

test('no pattern keeps the server busy', () => {
  const start = performance.now()
  const name = 'a'.repeat(250)
  const path = `${'a/'.repeat(2000)}c`
  assert.equal(filterPattern(`${'*a'.repeat(20)}*b`).test(name), false)
  assert.equal(filterPattern(`${'*a'.repeat(20)}*`).test(name), true)
  assert.equal(filterPattern(`a${'+'.repeat(30)}b`).test(name), false)
  assert.equal(filterPattern(`${'[ab]+'.repeat(20)}c`).test(name), false)
  assert.equal(filterPattern(`${'**/'.repeat(10)}b`).test(path), false)
  assert.equal(filterPattern('*'.repeat(100_000)).test(name), false, 'past belief: a name')
  assert.deepEqual(ownersOf(parseCodeOwners(`${'*a'.repeat(20)}*b @x\n${'**/'.repeat(10)}b @y`), [name, path]), [])
  assert.equal(matchesPattern(`${'*a'.repeat(30)}*b`, name), false)
  assert.equal(matchesPattern(`${'*a'.repeat(30)}*`, name), true)
  assert.ok(performance.now() - start < 2000, `${Math.round(performance.now() - start)} ms`)
})

test('a branch pattern\'s parts come one after another, none of them twice', () => {
  assert.ok(matchesPattern('*', 'main'))
  assert.ok(matchesPattern('a*a', 'aa'))
  assert.ok(!matchesPattern('a*a', 'a'), 'one a isn\'t both ends')
  assert.ok(matchesPattern('release/*-*-lts', 'release/1-2-lts'))
  assert.ok(!matchesPattern('release/*-*-lts', 'release/1-lts'))
  assert.ok(matchesPattern('*a*b*', 'xaxbx'))
  assert.ok(!matchesPattern('*b*a*', 'xaxbx'))
})
