import assert from 'node:assert/strict'
import { Buffer } from 'node:buffer'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { it } from 'node:test'
import { moveLines, parseHunks, patchKey } from '../server/utils/hunks.ts'

/** git's own -U0 diff of two versions of a file. */
function diff(before: string[], after: string[]) {
  const dir = mkdtempSync(join(tmpdir(), 'hunks-'))
  writeFileSync(join(dir, 'a'), `${before.join('\n')}\n`)
  writeFileSync(join(dir, 'b'), `${after.join('\n')}\n`)
  return parseHunks(spawnSync('git', ['diff', '--no-index', '-U0', 'a', 'b'], { cwd: dir, encoding: 'utf8' }).stdout)!
}

it('moveLines: lines above that change move it, its own lines changing make it outdated', () => {
  const before = ['a', 'b', 'c', 'd', 'e', 'f']
  // Two lines added at the top, one taken out between: line 5 (e) is now 6.
  const hunks = diff(before, ['new 1', 'new 2', 'a', 'b', 'd', 'e', 'f'])
  assert.deepEqual(moveLines(hunks, 5, 5), [6, 6])
  assert.deepEqual(moveLines(hunks, 1, 2), [3, 4])
  assert.equal(moveLines(hunks, 3, 3), null)
  assert.equal(moveLines(hunks, 2, 4), null)

  // Changed below it: nothing moves.
  assert.deepEqual(moveLines(diff(before, ['a', 'b', 'c', 'x', 'e', 'f']), 2, 3), [2, 3])
  // Lines put between a range's lines: outdated; right after it: not.
  assert.equal(moveLines(diff(before, ['a', 'b', 'in', 'c', 'd', 'e', 'f']), 2, 3), null)
  assert.deepEqual(moveLines(diff(before, ['a', 'b', 'c', 'after', 'd', 'e', 'f']), 2, 3), [2, 3])
  // The same file: no hunks, same place.
  assert.deepEqual(moveLines(diff(before, before), 4, 4), [4, 4])
})

it('parseHunks: a count left out is one; binary files have no lines', () => {
  assert.deepEqual(parseHunks('@@ -3 +3,0 @@\n-c\n'), [{ oldStart: 3, oldCount: 1, newStart: 3, newCount: 0 }])
  assert.equal(parseHunks('Binary files a/x.png and b/x.png differ\n'), null)
})

it('patchKey: the same change elsewhere in the file is the same; another change, or another binary, is not', () => {
  const dir = mkdtempSync(join(tmpdir(), 'patch-'))
  const git = (...args: string[]) => spawnSync('git', ['-C', dir, '-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { encoding: 'utf8' }).stdout.trim()
  const lines = Array.from({ length: 30 }, (_, i) => `line ${i}`)
  const commit = (files: Record<string, string | Buffer>) => {
    for (const [name, content] of Object.entries(files))
      writeFileSync(join(dir, name), content)
    git('add', '.')
    git('commit', '-qm', 'x')
    return git('rev-parse', 'HEAD')
  }
  const patch = (from: string, to: string) => git('diff', '--full-index', from, to)
  git('init', '-q')
  const base = commit({ 'a.txt': lines.join('\n'), 'b.bin': Buffer.from([0, 1]) })
  const change = (l: string[], text: string) => l.map(x => x === 'line 20' ? text : x).join('\n')
  const one = commit({ 'a.txt': change(lines, 'new') })
  // The base got two lines at the top, and the change came along.
  const longer = ['first', 'second', ...lines]
  const moved = commit({ 'a.txt': longer.join('\n') })
  const again = commit({ 'a.txt': change(longer, 'new') })
  const other = commit({ 'a.txt': change(longer, 'newer') })
  assert.equal(patchKey(patch(base, one)) === patchKey(patch(moved, again)), true)
  assert.equal(patchKey(patch(base, one)) === patchKey(patch(moved, other)), false)
  const picture = commit({ 'b.bin': Buffer.from([0, 2]) })
  const another = commit({ 'b.bin': Buffer.from([0, 3]) })
  assert.equal(patchKey(patch(other, picture)) === patchKey(patch(other, another)), false)
  // A line of the file that looks like git's own is the file's.
  const tricky = commit({ 'a.txt': 'index 1\n' })
  const trickier = commit({ 'a.txt': 'index 2\n' })
  assert.equal(patchKey(patch(another, tricky)) === patchKey(patch(another, trickier)), false)
})
