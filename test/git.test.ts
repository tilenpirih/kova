import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, it } from 'node:test'
import { git, parseBlame, repoDir, resolveSpec, treeEntry } from '../server/utils/git.ts'

const work = mkdtempSync(join(tmpdir(), 'git-test-'))
after(() => rmSync(work, { recursive: true, force: true }))
const sh = (...args: string[]) => execFileSync('git', ['-C', work, '-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { encoding: 'utf8' }).trim()
sh('init', '-q', '-b', 'main')
mkdirSync(join(work, 'src'))
writeFileSync(join(work, 'src/a.ts'), 'a')
writeFileSync(join(work, '*'), 'star')
sh('add', '.')
sh('commit', '-qm', 'first')
// A tag and a branch that are prefixes of each other: refs/tags/feature, refs/heads/feature/x.
sh('tag', 'feature')
sh('branch', 'feature/x')
const head = sh('rev-parse', 'HEAD')
const dir = join(work, '.git')

it('a ref with slashes: the longest that matches', async () => {
  assert.deepEqual(await resolveSpec(dir, 'feature/x/src/a.ts'), { ref: 'feature/x', commit: head, path: 'src/a.ts' })
  assert.deepEqual(await resolveSpec(dir, 'feature/src/a.ts'), { ref: 'feature', commit: head, path: 'src/a.ts' })
  assert.deepEqual(await resolveSpec(dir, 'main'), { ref: 'main', commit: head, path: '' })
  assert.deepEqual(await resolveSpec(dir, `${head.slice(0, 7)}/src`), { ref: head.slice(0, 7), commit: head, path: 'src' })
})

it('no options or revision expressions from a URL', async () => {
  assert.equal(await resolveSpec(dir, '--output=/tmp/x'), undefined)
  assert.equal(await resolveSpec(dir, 'HEAD~1'), undefined)
  assert.equal(await resolveSpec(dir, 'nope/src'), undefined)
})

it('paths are literal, not patterns', async () => {
  assert.equal((await treeEntry(dir, head, '*'))?.type, 'blob')
  assert.equal(await treeEntry(dir, head, 'src/*'), undefined)
  assert.equal((await treeEntry(dir, head, 'src'))?.type, 'tree')
})

it('repo names stay inside the data folder', () => {
  assert.equal(repoDir('/data', 'tilko', 'tim'), '/data/repos/tilko/tim.git')
  for (const [owner, name] of [['..', 'x'], ['a', '..'], ['a', '.git'], ['a/b', 'c'], ['a', 'b/../../c'], ['', 'x']])
    assert.equal(repoDir('/data', owner!, name!), undefined, `${owner}/${name}`)
})

it('blame: lines grouped by the commit that last changed them, dates in the author\'s zone', async () => {
  writeFileSync(join(work, 'b.txt'), 'one\ntwo\nthree\n')
  sh('add', 'b.txt')
  execFileSync('git', ['-C', work, '-c', 'user.name=Ann', '-c', 'user.email=ann@x', 'commit', '-qm', 'three lines'], { env: { ...process.env, GIT_AUTHOR_DATE: '2026-01-02T03:04:05+0130' } })
  const first = sh('rev-parse', 'HEAD')
  writeFileSync(join(work, 'b.txt'), 'one\n\tTWO\nthree\n')
  sh('commit', '-qam', 'louder')
  const second = sh('rev-parse', 'HEAD')
  const { commits, hunks } = parseBlame(await git(dir, ['blame', '--porcelain', second, '--', 'b.txt']))
  assert.deepEqual(hunks, [{ sha: first, lines: ['one'] }, { sha: second, lines: ['\tTWO'] }, { sha: first, lines: ['three'] }])
  assert.deepEqual(commits[first], { sha: first, subject: 'three lines', author: 'Ann', email: 'ann@x', date: '2026-01-02T03:04:05+01:30' })
})
