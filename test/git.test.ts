import type { Buffer } from 'node:buffer'
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { chmodSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, it } from 'node:test'
import { blame, cloneBare, cloneLocal, commitFiles, commitTally, commitTree, defaultBranch, deleteRef, fetchLocal, git, grep, housekeep, isRefName, lastCommits, listRefs, log, matchesPattern, memo, mergeTree, parseBlame, parseLfsCommand, parseSshCommand, postReceiveHook, preReceiveHook, rebaseOnto, renameBranch, renamedFrom, repoDir, repoSize, resolveSpec, startFrom, transplant, treeEntry, updateRef } from '../server/utils/git.ts'
import { isInternalAddress, isPublicHost } from '../server/utils/outbound.ts'
import { codeQuery } from '../shared/utils/codeQuery.ts'
import './t.ts'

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
  // A subgroup owns its repos by its whole path.
  assert.equal(repoDir('/data', 'acme/platform', 'api'), '/data/repos/acme/platform/api.git')
  for (const [owner, name] of [['..', 'x'], ['a', '..'], ['a', '.git'], ['a/../b', 'c'], ['a//b', 'c'], ['a/', 'c'], ['/a', 'c'], ['a/.b', 'c'], ['a', 'b/c'], ['a', 'b/../../c'], ['', 'x']])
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
  const { commits, hunks, before } = parseBlame(await git(dir, ['blame', '--porcelain', second, '--', 'b.txt']))
  assert.deepEqual(before, { [second]: { sha: first, path: 'b.txt' } })
  assert.deepEqual(hunks, [{ sha: first, lines: ['one'] }, { sha: second, lines: ['\tTWO'] }, { sha: first, lines: ['three'] }])
  assert.deepEqual(commits[first], { sha: first, subject: 'three lines', author: 'Ann', email: 'ann@x', date: '2026-01-02T03:04:05+01:30' })

  // A commit in .git-blame-ignore-revs is passed over; a list git can't read, or none, changes nothing.
  const who = async () => {
    const { hunks, ignoring } = await blame(dir, sh('rev-parse', 'HEAD'), 'b.txt')
    return [hunks.map(h => h.sha), !!ignoring]
  }
  assert.deepEqual(await who(), [[first, second, first], false])
  for (const [list, expected] of [[`# louder\n${second}\n${'0'.repeat(40)}\n`, [[first], true]], ['not a commit\n', [[first, second, first], false]]] as const) {
    writeFileSync(join(work, '.git-blame-ignore-revs'), list)
    sh('add', '.git-blame-ignore-revs')
    sh('commit', '-qm', 'ignore')
    assert.deepEqual(await who(), expected)
  }
  sh('rm', '-q', '.git-blame-ignore-revs')
  sh('commit', '-qm', 'no list')
})

it('ssh: git\'s two commands for a repo, nothing else', () => {
  assert.deepEqual(parseSshCommand(`git-upload-pack '/acme/kova.git'`), { service: 'git-upload-pack', owner: 'acme', name: 'kova' })
  assert.deepEqual(parseSshCommand(`git-receive-pack 'acme/my.site'`), { service: 'git-receive-pack', owner: 'acme', name: 'my.site' })
  assert.deepEqual(parseSshCommand(`git-upload-pack '/acme/platform/api.git'`), { service: 'git-upload-pack', owner: 'acme/platform', name: 'api' })
  for (const bad of [`sh -c 'id'`, `git-upload-pack '/acme/kova.git'; id`, `git-upload-pack '../../etc'`, `git-upload-pack '/acme/../x.git'`, `git-upload-pack '/a/../b/c.git'`, `git-upload-pack '/a//c.git'`, `git-upload-archive '/acme/kova.git'`, `git-upload-pack /acme/kova.git`])
    assert.equal(parseSshCommand(bad), undefined, bad)
  assert.deepEqual(parseLfsCommand('git-lfs-authenticate acme/kova.git upload'), { owner: 'acme', name: 'kova', upload: true })
  assert.deepEqual(parseLfsCommand(`git-lfs-authenticate '/acme/kova.git' download`), { owner: 'acme', name: 'kova', upload: false })
  assert.deepEqual(parseLfsCommand('git-lfs-authenticate acme/platform/api.git upload'), { owner: 'acme/platform', name: 'api', upload: true })
  for (const bad of [`git-lfs-authenticate 'acme/kova.git download`, 'git-lfs-authenticate acme/kova.git delete', 'git-lfs-authenticate ../x.git download', 'git-lfs-authenticate acme/kova.git download; id'])
    assert.equal(parseLfsCommand(bad), undefined, bad)
})

it('pull requests: merge, conflicts and rebase without a worktree; a moved branch isn\'t overwritten', async () => {
  const me = { name: 'Merger', email: 'm@x' }
  sh('checkout', '-q', '-b', 'pr-base')
  writeFileSync(join(work, 'base.txt'), 'one\n')
  sh('add', 'base.txt')
  sh('commit', '-qm', 'base')
  sh('checkout', '-q', '-b', 'pr-feature')
  writeFileSync(join(work, 'feature.txt'), 'new\n')
  sh('add', 'feature.txt')
  sh('commit', '-qm', 'feature')
  sh('checkout', '-q', '-b', 'pr-clash', 'pr-base')
  writeFileSync(join(work, 'base.txt'), 'clash\n')
  sh('commit', '-qam', 'clash')
  sh('checkout', '-q', 'pr-base')
  writeFileSync(join(work, 'base.txt'), 'two\n')
  sh('commit', '-qam', 'base moves on')
  const base = sh('rev-parse', 'pr-base')
  const feature = sh('rev-parse', 'pr-feature')

  const clean = await mergeTree(dir, base, feature)
  assert.equal(clean.conflicts.length, 0)
  const merge = await commitTree(dir, clean.tree!, [base, feature], 'Merge pull request #1\n', me)
  await assert.rejects(updateRef(dir, 'refs/heads/pr-base', merge, feature), 'the old value guards the update')
  await updateRef(dir, 'refs/heads/pr-base', merge, base)
  assert.equal(sh('log', '-1', '--format=%P %cn', 'pr-base'), `${base} ${feature} Merger`)
  assert.equal(sh('show', 'pr-base:feature.txt'), 'new')

  const clash = await mergeTree(dir, sh('rev-parse', 'pr-clash'), merge)
  assert.deepEqual({ ...clash, marked: undefined }, { tree: null, conflicts: ['base.txt'], marked: undefined })
  // Resolved in the browser: the marked file, fixed, on top of the marked tree, as a merge of both.
  assert.match(sh('cat-file', 'blob', `${clash.marked}:base.txt`), /^<<<<<<< [\s\S]*clash\n=======\ntwo\n>>>>>>> /)
  const resolved = await commitFiles(dir, clash.marked!, [{ path: 'base.txt', content: 'clash and two\n' }], 'Merge pr-base into pr-clash', me, undefined, [sh('rev-parse', 'pr-clash'), merge])
  assert.equal(sh('show', `${resolved}:base.txt`), 'clash and two')
  assert.equal(sh('show', `${resolved}:feature.txt`), 'new', 'what merged cleanly stays')
  assert.equal(sh('log', '-1', '--format=%P', resolved), `${sh('rev-parse', 'pr-clash')} ${merge}`)

  const tip = await rebaseOnto(dir, 'pr-base', sh('merge-base', merge, feature), sh('rev-parse', 'pr-clash'), me)
  assert.equal(tip, undefined, 'a conflicting rebase gives nothing')
  writeFileSync(join(work, 'other.txt'), 'x\n')
  sh('checkout', '-q', '-b', 'pr-rebase', base)
  sh('add', 'other.txt')
  sh('commit', '-qm', 'other')
  const rebased = await rebaseOnto(dir, 'pr-base', base, sh('rev-parse', 'pr-rebase'), me)
  assert.equal(sh('log', '-1', '--format=%P %s %cn', rebased!), `${merge} other Merger`)
  assert.equal(sh('rev-parse', 'pr-base'), merge, 'rebaseOnto moves nothing')
  sh('checkout', '-q', '-b', 'pr-merges', 'pr-rebase')
  sh('merge', '-q', '--no-edit', 'pr-base')
  assert.equal(await rebaseOnto(dir, 'pr-base', base, sh('rev-parse', 'pr-merges'), me), undefined, 'git replays no merge commits')
  await deleteRef(dir, 'refs/heads/pr-rebase', sh('rev-parse', 'pr-rebase'))
  assert.equal(sh('branch', '--list', 'pr-rebase'), '')
  sh('checkout', '-q', 'main')
})

it('branch patterns', () => {
  assert.ok(matchesPattern('main', 'main'))
  assert.ok(!matchesPattern('main', 'main2'))
  assert.ok(matchesPattern('release/*', 'release/1.0'))
  assert.ok(matchesPattern('release/*', 'release/1/hotfix'))
  assert.ok(!matchesPattern('release/*', 'release'))
  assert.ok(matchesPattern('*-stable', '2.x-stable'))
  assert.ok(!matchesPattern('v1.0', 'v1x0'), 'a dot is a dot')
})

it('pre-receive hook: protected branches refuse what the rules don\'t allow', () => {
  const bare = join(work, 'protected.git')
  const hooks = join(work, 'hooks-test')
  execFileSync('git', ['init', '-q', '--bare', bare])
  mkdirSync(hooks)
  writeFileSync(join(hooks, 'pre-receive'), preReceiveHook(process.execPath))
  chmodSync(join(hooks, 'pre-receive'), 0o755)
  // As under a data folder inside this project: Node reads the extensionless hook as an ES module.
  writeFileSync(join(hooks, 'package.json'), '{ "type": "module" }')
  const push = (rules: object[], ...args: string[]) => {
    try {
      execFileSync('git', ['-C', work, 'push', '-q', '--receive-pack', `git -c core.hooksPath=${hooks} receive-pack`, bare, ...args], { env: { ...process.env, FORGE_RULES: JSON.stringify(rules) }, stdio: 'pipe' })
      return 'ok'
    }
    catch (error) {
      return String((error as { stderr: Buffer }).stderr).match(/remote: (.*protected.*)/)?.[1]?.trim() ?? 'refused'
    }
  }
  const main = sh('rev-parse', 'main')
  const first = sh('rev-list', '--max-parents=0', 'main')
  assert.equal(push([], `${first}:refs/heads/main`), 'ok', 'no rules, no limits')
  assert.equal(push([{ pattern: 'main', push: false }], `${main}:refs/heads/main`), 'main is protected: changes go in through a pull request.')
  assert.equal(push([{ pattern: 'main', push: true }], `${main}:refs/heads/main`), 'ok', 'a fast-forward')
  assert.equal(push([{ pattern: 'main', push: true }], `+${first}:refs/heads/main`), 'main is protected: no force-push.')
  assert.equal(push([{ pattern: 'main', push: true, force: true }], `+${first}:refs/heads/main`), 'ok')
  assert.equal(push([{ pattern: 'ma*', push: true }], ':refs/heads/main'), 'main is protected: it can\'t be deleted.')
  assert.equal(push([{ pattern: 'main', push: false }], `${main}:refs/heads/other`), 'ok', 'other branches are free')
  const versions = [{ pattern: '*', push: true }, { tag: true, pattern: 'v*', push: false }]
  assert.equal(push(versions, `${first}:refs/tags/v1`), 'v1 is protected: you can\'t make it.')
  assert.equal(push(versions, `${first}:refs/tags/nightly`), 'ok', 'other tags are free')
  assert.equal(push([{ tag: true, pattern: 'v*', push: true }], `${first}:refs/tags/v1`), 'ok')
  assert.equal(push(versions, `+${main}:refs/tags/v1`), 'v1 is protected: you can\'t move it.')
  assert.equal(push(versions, ':refs/tags/v1'), 'v1 is protected: you can\'t delete it.')
  assert.equal(push([{ tag: true, pattern: '*', push: false }], `${main}:refs/heads/v1`), 'ok', 'a rule for tags is none for branches')
})

it('the post-receive hook: what changed, and a link to each branch\'s pull request or to open one', () => {
  const bare = join(work, 'answered.git')
  const hooks = join(work, 'answering')
  const pushed = join(work, 'pushed')
  execFileSync('git', ['init', '-q', '--bare', '-b', 'main', bare])
  mkdirSync(hooks)
  writeFileSync(join(hooks, 'post-receive'), postReceiveHook())
  chmodSync(join(hooks, 'post-receive'), 0o755)
  const push = (env: Record<string, string>, ...args: string[]) => {
    writeFileSync(pushed, '')
    // git's own "To …" and ref lines go to stderr too: only what the server said.
    const { stderr } = spawnSync('git', ['-C', work, 'push', '--receive-pack', `git -c core.hooksPath=${hooks} receive-pack`, bare, ...args], { env: { ...process.env, FORGE_PUSHED: pushed, FORGE_WEB: 'https://kova.test/acme/app', ...env }, encoding: 'utf8' })
    return { said: stderr.split('\n').filter(l => l.startsWith('remote:')).map(l => l.slice(7).trim()).filter(Boolean), moved: readFileSync(pushed, 'utf8').trim().split('\n') }
  }
  const main = sh('rev-parse', 'main')
  const zero = '0'.repeat(40)
  assert.deepEqual(push({}, `${main}:refs/heads/main`), { said: [], moved: [`${zero} ${main} refs/heads/main`] }, 'nothing on the default branch')
  assert.deepEqual(push({}, `${main}:refs/heads/fix/login`).said, ['Open a pull request for fix/login:', 'https://kova.test/acme/app/compare/main...fix/login'])
  assert.deepEqual(push({ FORGE_PULLS: '12:fix 7:fix/login2' }, `${main}:refs/heads/fix/login2`).said, ['Pull request #7:', 'https://kova.test/acme/app/pull/7'])
  assert.deepEqual(push({ FORGE_BASE: 'trunk', FORGE_OWNER: 'mira:' }, `${main}:refs/heads/new`).said[1], 'https://kova.test/acme/app/compare/trunk...mira:new', 'from a fork')
  assert.deepEqual(push({}, ':refs/heads/new', `${main}:refs/tags/v1`, `${main}:refs/heads/a#b`), { said: [], moved: [`${main} ${zero} refs/heads/new`, `${zero} ${main} refs/tags/v1`, `${zero} ${main} refs/heads/a#b`] })
  assert.equal(push({}, ...[1, 2, 3, 4, 5].map(n => `${main}:refs/heads/many${n}`)).said.length, 6, 'three at most')
  assert.deepEqual(push({ FORGE_WEB: '' }, `${main}:refs/heads/quiet`).said, [])
  assert.equal(execFileSync('git', ['-C', bare, 'symbolic-ref', 'HEAD'], { encoding: 'utf8' }).trim(), 'refs/heads/main')

  // The first branch of an empty repository is its default one: a clone has something to check out.
  for (const [branches, first] of [[['trunk'], 'trunk'], [['a', 'master'], 'master'], [['z', 'b'], 'z'], [['main', 'master'], 'main']] as const) {
    rmSync(bare, { recursive: true })
    execFileSync('git', ['init', '-q', '--bare', '-b', 'main', bare])
    const { said } = push({ FORGE_NEW: 'acme/app (private)' }, ...branches.map(b => `${main}:refs/heads/${b}`))
    assert.deepEqual(said.slice(0, 2), ['acme/app (private) is here now:', 'https://kova.test/acme/app'])
    assert.equal(said.filter(l => l.startsWith('Open a')).length, branches.length - 1, 'nothing to open for the default one')
    assert.equal(execFileSync('git', ['-C', bare, 'symbolic-ref', 'HEAD'], { encoding: 'utf8' }).trim(), `refs/heads/${first}`)
  }
})

it('grep: lines with the text as typed, any case, grouped by file; none is an empty list', async () => {
  writeFileSync(join(work, 'g:1.txt'), 'Alpha\nbeta -e alpha\n')
  sh('add', 'g:1.txt')
  sh('commit', '-qm', 'grep')
  const commit = sh('rev-parse', 'HEAD')
  assert.deepEqual((await grep(dir, commit, 'ALPHA')).files, [{ path: 'g:1.txt', matches: [{ line: 1, text: 'Alpha' }, { line: 2, text: 'beta -e alpha' }] }])
  assert.deepEqual((await grep(dir, commit, '-e alpha')).files.map(f => f.path), ['g:1.txt'])
  assert.deepEqual((await grep(dir, commit, 'a.p')).files, [])
  assert.equal((await grep(dir, commit, 'a', { maxBuffer: 20 })).truncated, true)
})

it('a renamed file\'s history goes on under its old name', async () => {
  const text = Array.from({ length: 20 }, (_, i) => `line ${i}`).join('\n')
  writeFileSync(join(work, 'old name.txt'), text)
  sh('add', '-A')
  sh('commit', '-qm', 'born')
  const born = sh('rev-parse', 'HEAD')
  mkdirSync(join(work, 'ž'))
  sh('mv', 'old name.txt', 'ž/new.txt')
  writeFileSync(join(work, 'ž/new.txt'), `${text}\nand one more`)
  sh('commit', '-qam', 'moved')
  const moved = sh('rev-parse', 'HEAD')
  assert.deepEqual((await log(dir, moved, { path: 'ž/new.txt' })).map(c => c.sha), [moved])
  assert.deepEqual(await renamedFrom(dir, moved, 'ž/new.txt'), { sha: born, path: 'old name.txt' })
  assert.equal(await renamedFrom(dir, born, 'old name.txt'), undefined)
  // Blame crosses the rename by itself, and says where the lines were.
  const { hunks, before } = await blame(dir, moved, 'ž/new.txt')
  assert.deepEqual(hunks.map(h => h.sha), [born, moved])
  assert.deepEqual(before[moved], { sha: born, path: 'old name.txt' })
  sh('rm', '-rq', 'ž')
  sh('commit', '-qm', 'gone again')
})

it('a code search looks only where its path: words say', async () => {
  assert.deepEqual(codeQuery('  use path:server/ fetch PATH:*.ts '), { text: 'use fetch', paths: ['server/', '*.ts'] })
  assert.deepEqual(codeQuery('path:server/'), { text: 'path:server/', paths: [] })
  assert.deepEqual(codeQuery('path: string'), { text: 'path: string', paths: [] })
  mkdirSync(join(work, 'Where', 'deep'), { recursive: true })
  for (const path of ['Where/a.ts', 'Where/deep/b.vue', 'Where/[c].ts', 'where.md'])
    writeFileSync(join(work, path), 'needle here\n')
  sh('add', '-A')
  sh('commit', '-qm', 'where')
  const commit = sh('rev-parse', 'HEAD')
  const found = async (...paths: string[]) => (await grep(dir, commit, 'needle', { paths })).files.map(f => f.path).sort()
  assert.deepEqual(await found(), ['Where/[c].ts', 'Where/a.ts', 'Where/deep/b.vue', 'where.md'])
  assert.deepEqual(await found('where/'), ['Where/[c].ts', 'Where/a.ts', 'Where/deep/b.vue'])
  assert.deepEqual(await found('*.ts'), ['Where/[c].ts', 'Where/a.ts'])
  assert.deepEqual(await found('where/*.vue', '*.md'), ['Where/deep/b.vue', 'where.md'])
  // What git would read as a pattern or as its own magic is a name.
  assert.deepEqual(await found('[c]'), ['Where/[c].ts'])
  assert.deepEqual(await found(':(top)'), [])
  assert.deepEqual(await found('?.ts'), [])
  assert.deepEqual(await found('a\0b'), [])
  sh('rm', '-rq', 'Where', 'where.md')
  sh('commit', '-qm', 'nowhere')
})

it('searches ignore the case of every alphabet, whatever the server\'s own language', async () => {
  writeFileSync(join(work, 'čas.txt'), 'Čas teče\n')
  sh('add', 'čas.txt')
  sh('commit', '-qm', 'Čas za Žabe')
  const commit = sh('rev-parse', 'HEAD')
  assert.deepEqual((await grep(dir, commit, 'čAS')).files.map(f => f.path), ['čas.txt'])
  assert.deepEqual((await log(dir, commit, { message: 'žabe' })).map(c => c.subject), ['Čas za Žabe'])
  sh('rm', '-q', 'čas.txt')
  sh('commit', '-qm', 'gone')
})

it('ref names: what git takes, nothing that reads as an option or a revision', async () => {
  assert.equal(await isRefName('refs/tags/v1.2.0'), true)
  assert.equal(await isRefName('refs/tags/release/2026-11'), true)
  for (const bad of ['refs/tags/a b', 'refs/tags/a..b', 'refs/tags/a~1', 'refs/tags/a^', 'refs/tags/a:b', 'refs/tags/', 'refs/tags/x.lock', 'refs/tags/a\0b', '--help'])
    assert.equal(await isRefName(bad), false, bad)
})

it('a commit is made whatever its author is called and its title holds', async () => {
  const head = sh('rev-parse', 'HEAD')
  for (const [name, shown] of [['.', 'me@x'], ['<>', 'me@x'], ['A\0nn', 'Ann'], ['Žan', 'Žan'], ['李', '李']] as const) {
    const sha = await commitTree(dir, `${head}^{tree}`, [head], 'One\0two\n', { name, email: 'me@x' })
    assert.equal(await git(dir, ['show', '-s', '--format=%an|%s', sha]), `${shown}|Onetwo\n`)
  }
})

it('a path that leaves the repository has nothing at it', async () => {
  for (const path of ['../../etc/passwd', '/etc/passwd', 'a\0b', '.', ''])
    assert.equal(await treeEntry(dir, sh('rev-parse', 'HEAD'), path), undefined, path)
})

it('commitFiles: writes, deletes and moves files without a worktree, keeping modes; bad paths refused', async () => {
  writeFileSync(join(work, 'run.sh'), 'echo hi')
  chmodSync(join(work, 'run.sh'), 0o755)
  sh('add', 'run.sh')
  sh('commit', '-qm', 'script')
  const parent = sh('rev-parse', 'HEAD')
  const me = { name: 'Ann', email: 'ann@x' }
  const sha = await commitFiles(dir, parent, [
    { path: 'run.sh', content: 'echo bye' },
    { path: 'docs/new file.md', content: '# New' },
    { path: 'src/b.ts', from: 'src/a.ts' },
    { path: '*', content: null },
  ], 'Edit in the browser', me)
  assert.equal(sh('log', '-1', '--format=%P %an %s', sha), `${parent} Ann Edit in the browser`)
  assert.equal(sh('show', `${sha}:run.sh`), 'echo bye')
  assert.equal(sh('show', `${sha}:docs/new file.md`), '# New')
  assert.equal(sh('show', `${sha}:src/b.ts`), 'a')
  assert.match(sh('ls-tree', sha, 'run.sh'), /^100755 /)
  assert.equal(sh('ls-tree', '--name-only', sha, 'src/a.ts', '*'), '')
  for (const path of ['../x', '.git/config', 'a/.GIT/hooks', '.git./x', '/abs', 'a//b', 'a/'])
    await assert.rejects(commitFiles(dir, parent, [{ path, content: 'x' }], 'bad', me), path)
  assert.equal(sh('rev-parse', 'HEAD'), parent)
})

it('renames a branch in one step, HEAD with it; not onto one that\'s there or in the way', async () => {
  const bare = join(work, 'rename.git')
  execFileSync('git', ['clone', '-q', '--bare', dir, bare])
  const main = { full: 'refs/heads/main', commit: sh('rev-parse', 'main') }
  await assert.rejects(renameBranch(bare, main, 'feature/x', true))
  // A folder can't be a file too: feature/x is in the way of "feature".
  await assert.rejects(renameBranch(bare, main, 'feature', true))
  await assert.rejects(renameBranch(bare, { ...main, commit: 'f'.repeat(40) }, 'trunk', true))
  assert.equal(await defaultBranch(bare, await listRefs(bare)), 'main')
  await renameBranch(bare, main, 'trunk', true)
  const refs = await listRefs(bare)
  assert.equal(await defaultBranch(bare, refs), 'trunk')
  assert.deepEqual(refs.map(r => r.name).filter(n => ['main', 'trunk'].includes(n)), ['trunk'])
})

it('log: commits by words in their message, as typed and in any case, and by author', async () => {
  const bare = join(work, 'log.git')
  execFileSync('git', ['clone', '-q', '--bare', dir, bare])
  let tip = head
  for (const [name, message] of [['Ana', 'Fix [ci] cache'], ['Bo', 'fix the cache']] as const)
    tip = await commitFiles(bare, tip, [{ path: name, content: message }], message, { name, email: `${name}@x.test` })
  const subjects = async (options: object) => (await log(bare, tip, options)).map(c => c.subject)
  assert.deepEqual(await subjects({ message: 'FIX' }), ['fix the cache', 'Fix [ci] cache'])
  assert.deepEqual(await subjects({ message: '[ci]' }), ['Fix [ci] cache'])
  assert.deepEqual(await subjects({ message: 'fix', author: 'ana@x' }), ['Fix [ci] cache'])
  assert.deepEqual(await subjects({ message: 'nope' }), [])
})

it('commitTally: people by how many commits they made, and in which week', async () => {
  const bare = join(work, 'tally.git')
  execFileSync('git', ['init', '-q', '--bare', bare])
  const tree = execFileSync('git', ['--git-dir', bare, 'mktree'], { input: '', encoding: 'utf8' }).trim()
  let tip = ''
  for (const [name, date] of [['Ana', '2026-01-05'], ['Bo', '2026-01-06'], ['Ana', '2026-01-13'], ['Ana', '2025-01-01']]) {
    const env = { ...process.env, GIT_AUTHOR_NAME: name, GIT_AUTHOR_EMAIL: 'x@x', GIT_COMMITTER_NAME: 'c', GIT_COMMITTER_EMAIL: 'c@c', GIT_AUTHOR_DATE: `${date}T12:00:00Z` }
    tip = execFileSync('git', ['--git-dir', bare, 'commit-tree', tree, ...(tip ? ['-p', tip] : []), '-m', 'x'], { env, encoding: 'utf8' }).trim()
  }
  assert.deepEqual(await commitTally(bare, tip, Date.parse('2026-01-05') / 1000, 2), [{ name: 'Ana', commits: 3, weeks: [1, 1] }, { name: 'Bo', commits: 1, weeks: [1, 0] }])
})

it('imports: only http(s) from the internet, credentials not kept', async () => {
  for (const host of ['127.0.0.1', '10.0.0.5', '192.168.1.1', '169.254.169.254', '[::1]', '::ffff:127.0.0.1', 'fd00::1', 'localhost', '::ffff:7f00:1', '224.0.0.1', '255.255.255.255', '192.0.2.1', '64:ff9b::7f00:1', '2002:7f00:1::'])
    assert.equal(await isPublicHost(host), false, host)
  assert.equal(await isPublicHost('8.8.8.8'), true)
  assert.equal(await isPublicHost('[2606:4700::1111]'), true)
  // A proxy's X-Forwarded-For is believed only from these (rateLimit.ts clientIp).
  for (const peer of ['127.0.0.1', '::1', '::ffff:172.17.0.1', '10.0.0.5', 'fd00::1'])
    assert.equal(isInternalAddress(peer), true, peer)
  for (const peer of ['8.8.8.8', '::ffff:1.1.1.1', '2606:4700::1111', 'unknown'])
    assert.equal(isInternalAddress(peer), false, peer)
  const into = join(work, 'imported.git')
  for (const url of [`file://${dir}`, dir, `ext::sh -c touch% ${join(work, 'pwned')}`])
    await assert.rejects(cloneBare(url, into), url)
  assert.throws(() => execFileSync('test', ['-e', join(work, 'pwned')]))
})

it('repoSize: what count-objects says, in bytes; nothing for a folder that is no repo', async () => {
  const size = await repoSize(dir)
  assert.ok(size > 0 && size % 1024 === 0, String(size))
  assert.equal(await repoSize(join(work, 'nope')), 0)
})

it('refs are kept until one moves, and seen at once when one does', async () => {
  const repo = join(work, 'refs.git')
  execFileSync('git', ['init', '-q', '--bare', '-b', 'main', repo])
  const g = (...args: string[]) => execFileSync('git', ['--git-dir', repo, '-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { encoding: 'utf8', input: '' }).trim()
  const empty = g('hash-object', '-t', 'tree', '-w', '--stdin')
  const [one, two] = [g('commit-tree', empty, '-m', 'one'), g('commit-tree', empty, '-m', 'two')]
  // As if the refs last changed a minute ago, so listRefs keeps them; a change after that is "now" again.
  const settle = () => {
    const then = new Date(Date.now() - 60_000)
    const folders = ['refs/heads', 'refs/tags'].flatMap(top => [top, ...readdirSync(join(repo, top), { recursive: true, withFileTypes: true })
      .filter(e => e.isDirectory())
      .map(e => join(e.parentPath.slice(repo.length + 1), e.name))])
    for (const path of [...folders, 'packed-refs'])
      utimesSync(join(repo, path), then, then)
  }
  const refs = async () => (await listRefs(repo)).map(r => `${r.full} ${r.commit === one ? 'one' : r.commit === two ? 'two' : r.commit}`)

  g('update-ref', 'refs/heads/main', one)
  g('pack-refs', '--all')
  settle()
  assert.deepEqual(await refs(), ['refs/heads/main one'])
  assert.deepEqual(await refs(), ['refs/heads/main one'])
  g('branch', 'feature/x', one)
  assert.deepEqual(await refs(), ['refs/heads/feature/x one', 'refs/heads/main one'])
  settle()
  await refs()
  // Only refs/heads/feature changes here.
  g('update-ref', 'refs/heads/feature/x', two)
  assert.deepEqual(await refs(), ['refs/heads/feature/x two', 'refs/heads/main one'])
  settle()
  await refs()
  g('pack-refs', '--all')
  settle()
  assert.deepEqual(await refs(), ['refs/heads/feature/x two', 'refs/heads/main one'])
  g('update-ref', '-d', 'refs/heads/feature/x')
  assert.deepEqual(await refs(), ['refs/heads/main one'])
  settle()
  await refs()
  g('tag', '-a', 'v1', '-m', 'v1', two)
  assert.deepEqual(await refs(), ['refs/heads/main one', 'refs/tags/v1 two'])

  assert.equal(await defaultBranch(repo, await listRefs(repo)), 'main')
  g('branch', 'dev', two)
  g('symbolic-ref', 'HEAD', 'refs/heads/dev')
  assert.equal(await defaultBranch(repo, await listRefs(repo)), 'dev')
  g('symbolic-ref', 'HEAD', 'refs/heads/gone')
  assert.equal(await defaultBranch(repo, await listRefs(repo)), 'dev', 'HEAD nowhere: the first branch')
})

it('memo: one computation for callers at once, a failure not kept, the oldest dropped', async () => {
  const kept = memo<number>(2)
  let calls = 0
  const slow = () => new Promise<number>(resolve => setTimeout(() => resolve(++calls), 5))
  assert.deepEqual(await Promise.all([kept('x', slow), kept('x', slow)]), [1, 1])
  await assert.rejects(kept('bad', () => Promise.reject(new Error('no'))))
  assert.equal(await kept('bad', async () => 7), 7, 'a failure is tried again')
  assert.equal(await kept('x', slow), 1, 'kept')
  await kept('y', slow)
  assert.equal(await kept('bad', slow), 3, 'the least recently used was dropped')
})

it('housekeep: a gc (and a bitmap) for a repo with packs and none, git\'s own thresholds after that', async () => {
  const repo = join(work, 'housekeep.git')
  execFileSync('git', ['clone', '-q', '--bare', '--no-local', dir, repo])
  const packs = () => readdirSync(join(repo, 'objects/pack')).map(f => f.replace(/^pack-[0-9a-f]+/, '')).sort()
  assert.deepEqual(packs().filter(f => f.endsWith('.bitmap')), [], 'a clone comes without one')
  await housekeep(repo)
  assert.deepEqual(packs().filter(f => f.endsWith('.bitmap')), ['.bitmap'])
  await housekeep(repo)
  assert.equal(packs().filter(f => f.endsWith('.pack')).length, 1, 'then --auto, which leaves a single pack alone')
  const empty = join(work, 'housekeep-empty.git')
  execFileSync('git', ['init', '-q', '--bare', empty])
  await housekeep(empty)
})

it('lastCommits: each entry\'s last change, a folder by anything under it, names with spaces and newlines too', async () => {
  const repo = mkdtempSync(join(tmpdir(), 'last-'))
  after(() => rmSync(repo, { recursive: true, force: true }))
  const run = (...args: string[]) => execFileSync('git', ['-C', repo, '-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { encoding: 'utf8' }).trim()
  run('init', '-q', '-b', 'main')
  mkdirSync(join(repo, 'src/deep'), { recursive: true })
  writeFileSync(join(repo, 'old.txt'), '1')
  writeFileSync(join(repo, 'src/deep/a.ts'), '1')
  writeFileSync(join(repo, 'with space\nand newline'), '1')
  run('add', '.')
  run('commit', '-qm', 'first')
  const first = run('rev-parse', 'HEAD')
  writeFileSync(join(repo, 'src/deep/a.ts'), '2')
  run('commit', '-qam', 'deep change')
  const second = run('rev-parse', 'HEAD')
  writeFileSync(join(repo, 'new.txt'), '1')
  run('add', '.')
  run('commit', '-qm', 'new file')
  const third = run('rev-parse', 'HEAD')
  const dir = join(repo, '.git')

  const top = await lastCommits(dir, third, '', ['new.txt', 'old.txt', 'src', 'with space\nand newline'])
  assert.deepEqual(Object.fromEntries(Object.entries(top).map(([name, c]) => [name, c.sha])), {
    'new.txt': third,
    'src': second,
    'old.txt': first,
    'with space\nand newline': first,
  })
  assert.equal(top.src!.subject, 'deep change')
  assert.deepEqual(Object.keys(await lastCommits(dir, third, 'src', ['deep'])), ['deep'])
  // At an older commit, as it was then.
  assert.equal((await lastCommits(dir, first, 'src/deep', ['a.ts']))['a.ts']!.sha, first)
})

it('lastCommits: through a merge as `git log -1 -- path` answers it', async () => {
  const repo = mkdtempSync(join(tmpdir(), 'last-merge-'))
  after(() => rmSync(repo, { recursive: true, force: true }))
  // A second apart each, so the walk's newest-first order is the order they're made in.
  let second = 1_700_000_000
  const run = (...args: string[]) => {
    const date = `${second++} +0000`
    return execFileSync('git', ['-C', repo, '-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { encoding: 'utf8', env: { ...process.env, GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date } }).trim()
  }
  const write = (file: string, text: string) => writeFileSync(join(repo, file), text)
  run('init', '-q', '-b', 'main')
  write('kept.txt', '1')
  write('both.txt', '1\n2\n3\n4\n5\n')
  write('dropped.txt', '1')
  run('add', '.')
  run('commit', '-qm', 'first')
  const first = run('rev-parse', 'HEAD')
  run('checkout', '-q', '-b', 'side')
  write('kept.txt', 'side')
  run('commit', '-qam', 'kept on the side')
  const kept = run('rev-parse', 'HEAD')
  write('dropped.txt', 'side')
  write('both.txt', '1\n2\n3\n4\nside\n')
  run('commit', '-qam', 'dropped by the merge, and one edit of two')
  run('checkout', '-q', 'main')
  write('both.txt', 'main\n2\n3\n4\n5\n')
  run('commit', '-qam', 'the other edit')
  // The merge takes both edits of both.txt and leaves dropped.txt as main had it.
  run('merge', '-q', '--no-ff', '--no-commit', 'side')
  run('checkout', 'main', '--', 'dropped.txt')
  run('commit', '-qm', 'merge')
  const merge = run('rev-parse', 'HEAD')

  const last = await lastCommits(join(repo, '.git'), merge, '', ['kept.txt', 'both.txt', 'dropped.txt'])
  assert.deepEqual(Object.fromEntries(Object.entries(last).map(([name, c]) => [name, c.sha])), { 'kept.txt': kept, 'both.txt': merge, 'dropped.txt': first })
  for (const name of ['kept.txt', 'both.txt', 'dropped.txt'])
    assert.equal(last[name]!.sha, run('log', '-1', '--format=%H', '--', name))
})

it('a repo from a template: its files as one commit, no history, nothing shared', async () => {
  const root = mkdtempSync(join(tmpdir(), 'template-'))
  const from = join(root, 'from.git')
  const made = join(root, 'made.git')
  execFileSync('git', ['clone', '--bare', '-q', dir, from])
  await startFrom(from, head, made, 'trunk', { name: 'M', email: 'm@x' })
  rmSync(from, { recursive: true, force: true })
  assert.equal(await defaultBranch(made, await listRefs(made)), 'trunk')
  assert.equal((await git(made, ['log', '--format=%an %s'])).trim(), 'M Initial commit')
  assert.equal(await git(made, ['rev-parse', 'trunk^{tree}']), await git(dir, ['rev-parse', `${head}^{tree}`]))
  assert.equal((await git(made, ['fsck', '--no-progress', '--no-dangling'])).trim(), '')
  await assert.rejects(git(made, ['cat-file', '-e', head]), 'the old commits stay behind')
  rmSync(root, { recursive: true, force: true })
})

it('forks: a local clone of branches and tags with no remote, a fork\'s branch fetched into its upstream, either deletable', async () => {
  const root = mkdtempSync(join(tmpdir(), 'fork-'))
  const upstream = join(root, 'up.git')
  const fork = join(root, 'fork.git')
  execFileSync('git', ['clone', '--bare', '-q', dir, upstream])
  await git(upstream, ['update-ref', 'refs/pull/1/head', head])
  await cloneLocal(upstream, fork)
  const refs = (await git(fork, ['for-each-ref', '--format=%(refname)'])).trim().split('\n')
  assert.ok(refs.includes('refs/heads/main') && refs.includes('refs/tags/feature'))
  assert.ok(!refs.some(r => r.startsWith('refs/pull/')), 'pull request refs stay upstream')
  assert.equal((await git(fork, ['remote'])).trim(), '')
  // A commit only the fork has, then into the upstream: first with no ref, then as a pull request's head.
  const tree = (await git(fork, ['rev-parse', 'main^{tree}'])).trim()
  const sha = await commitTree(fork, tree, [head], 'In the fork', { name: 'F', email: 'f@x' })
  await git(fork, ['update-ref', 'refs/heads/topic', sha])
  await assert.rejects(git(upstream, ['cat-file', '-e', sha]))
  await fetchLocal(upstream, fork, 'topic')
  await git(upstream, ['cat-file', '-e', sha])
  assert.ok(!(await git(upstream, ['for-each-ref', '--format=%(refname)'])).includes('topic'), 'no ref for a comparison')
  await fetchLocal(upstream, fork, 'topic', 'refs/pull/2/head')
  assert.equal((await git(upstream, ['rev-parse', 'refs/pull/2/head'])).trim(), sha)
  // Hardlinked, not borrowed: the fork outlives its upstream.
  rmSync(upstream, { recursive: true, force: true })
  assert.equal((await git(fork, ['fsck', '--no-progress', '--no-dangling'])).trim(), '')
  rmSync(root, { recursive: true, force: true })
})

it('transplant: a commit once more on another branch, its author\'s; a merge as what it brought; and taken out again', async () => {
  const me = { name: 'Me', email: 'me@x' }
  sh('checkout', '-q', '-b', 'pick-from', head)
  writeFileSync(join(work, 'picked.txt'), 'one\n')
  sh('add', 'picked.txt')
  execFileSync('git', ['-C', work, '-c', 'user.name=Ann', '-c', 'user.email=ann@x', 'commit', '-qm', 'Pick me\n\nIt says why.'], { env: { ...process.env, GIT_AUTHOR_DATE: '2026-01-02T03:04:05+0130' } })
  const sha = sh('rev-parse', 'HEAD')
  sh('checkout', '-q', '-b', 'pick-onto', head)
  writeFileSync(join(work, 'other.txt'), 'other\n')
  sh('add', 'other.txt')
  sh('commit', '-qm', 'other')
  const onto = sh('rev-parse', 'HEAD')

  const picked = await transplant(dir, 'pick', { sha, parent: head }, onto, me)
  assert.equal(sh('show', '-s', '--format=%an %aI|%cn|%P|%B', picked!), `Ann 2026-01-02T03:04:05+01:30|Me|${onto}|Pick me\n\nIt says why.\n\n(cherry picked from commit ${sha})`)
  assert.equal(sh('show', `${picked}:picked.txt`), 'one')
  assert.equal(sh('show', `${picked}:other.txt`), 'other')
  // There already; and in a merge, brought into its first parent.
  assert.equal(await transplant(dir, 'pick', { sha, parent: head }, picked!, me), undefined)
  sh('merge', '-q', '--no-ff', '-m', 'merged', 'pick-from')
  const merged = sh('rev-parse', 'HEAD')
  const again = await transplant(dir, 'pick', { sha: merged, parent: onto }, head, me)
  assert.equal(sh('diff', '--name-only', head, again!), 'picked.txt')

  const undone = await transplant(dir, 'revert', { sha: merged, parent: onto }, merged, me)
  assert.equal(sh('show', '-s', '--format=%an|%B', undone!), `Me|Revert "merged"\n\nThis reverts commit ${merged}.`)
  assert.equal(sh('diff', '--name-only', onto, undone!), '')
  assert.equal(await transplant(dir, 'revert', { sha, parent: head }, onto, me), undefined)
  // The same file with other words in it.
  writeFileSync(join(work, 'picked.txt'), 'two\n')
  sh('commit', '-qam', 'changed since')
  assert.equal(await transplant(dir, 'revert', { sha, parent: head }, sh('rev-parse', 'HEAD'), me), null)
  sh('checkout', '-q', 'main')
})
