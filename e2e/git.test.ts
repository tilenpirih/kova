import type { Ask, Site } from './site.ts'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { commit, git, startSite, tip, until } from './site.ts'

// The real git against it, over HTTP and SSH.

let site: Site
let ann: Ask, ben: Ask
let token = ''
const R = '/api/repos/ann/code'

before(async () => {
  site = await startSite()
  ann = await site.person('ann')
  ben = await site.person('ben')
  token = (await ann('POST', '/api/me/tokens', { name: 'git' })).token
  await ann('POST', '/api/repos', { owner: 'ann', name: 'code', private: true, readme: true })
})
after(() => site.stop())

const http = (secret: string, repo = 'ann/code', name = 'ann') => `${site.base.replace('://', `://${name}:${secret}@`)}/${repo}.git`
/** A key pair of its own, and git's ssh with it. */
function key(name: string) {
  const file = join(site.dir, name)
  execFileSync('ssh-keygen', ['-q', '-t', 'ed25519', '-N', '', '-C', name, '-f', file])
  return {
    text: readFileSync(`${file}.pub`, 'utf8'),
    ssh: `ssh -F none -i ${file} -p ${site.sshPort} -o IdentitiesOnly=yes -o BatchMode=yes -o StrictHostKeyChecking=no -o UserKnownHostsFile=${join(site.dir, 'known_hosts')} -o LogLevel=ERROR`,
  }
}
const ssh = (repo = 'ann/code') => `ssh://git@127.0.0.1/${repo}.git`
async function change(dir: string, path: string) {
  writeFileSync(join(dir, path), `${path}\n`)
  await git(['add', '-A'], { cwd: dir })
  await git(['commit', '-qm', `Add ${path}`], { cwd: dir })
}

test('clone, push and fetch over HTTP with a token, and not with a wrong one', async () => {
  const dir = join(site.dir, 'http')
  await git(['clone', '-q', http(token), dir])
  await change(dir, 'a.txt')
  await git(['push', '-q', 'origin', 'HEAD:main', 'HEAD:refs/heads/work'], { cwd: dir })
  assert.equal(await tip(ann, 'ann/code', 'main'), await git(['rev-parse', 'HEAD'], { cwd: dir }))
  await commit(ann, 'ann/code', 'main', { 'web.txt': 'web\n' })
  await git(['pull', '-q', '--ff-only', 'origin', 'main'], { cwd: dir })
  assert.equal(readFileSync(join(dir, 'web.txt'), 'utf8'), 'web\n')
  await assert.rejects(git(['ls-remote', http('gt_wrong')]))
  const theirs = (await ben('POST', '/api/me/tokens', { name: 'git' })).token
  await assert.rejects(git(['ls-remote', `${site.base.replace('://', `://ben:${theirs}@`)}/ann/code.git`]), /not found/)
})

test('a push opens nothing it may not: a protected branch, a protected tag', async () => {
  await ann('POST', `${R}/collaborators`, { name: 'ben', role: 'write' })
  await ann('POST', `${R}/protection`, { pattern: 'main', pushLevel: 'maintain', mergeLevel: 'write', requiredApprovals: 0, allowForcePush: false, allowDeletion: false, requiredChecks: [], dropApprovals: false, ownersApprove: false, threadsResolved: false, upToDate: false })
  await ann('POST', `${R}/protection/tags`, { pattern: 'v*', level: 'maintain' })
  const secret = (await ben('POST', '/api/me/tokens', { name: 'git' })).token
  const dir = join(site.dir, 'ben')
  await git(['clone', '-q', `${site.base.replace('://', `://ben:${secret}@`)}/ann/code.git`, dir])
  await change(dir, 'ben.txt')
  const before = await tip(ann, 'ann/code', 'main')
  for (const ref of ['main', 'refs/tags/v1'])
    await assert.rejects(git(['push', 'origin', `HEAD:${ref}`], { cwd: dir }), /rejected|declined/)
  // All or nothing isn't asked for: the branch beside them goes in.
  await git(['push', '-q', 'origin', 'HEAD:refs/heads/bens'], { cwd: dir })
  assert.equal(await tip(ann, 'ann/code', 'main'), before)
  // Not even its maintainer rewrites it.
  const own = join(site.dir, 'force')
  await git(['clone', '-q', http(token), own])
  await git(['commit', '-q', '--amend', '-m', 'Rewritten'], { cwd: own })
  await assert.rejects(git(['push', '-f', 'origin', 'HEAD:main'], { cwd: own }), /rejected|declined/)
})

test('SSH: one\'s own key, a deploy key that only reads, and no shell', async () => {
  const own = key('own')
  await ann('POST', '/api/me/keys', { key: own.text })
  const dir = join(site.dir, 'ssh')
  await git(['clone', '-q', ssh(), dir], own)
  await change(dir, 'ssh.txt')
  await git(['push', '-q', 'origin', 'HEAD:refs/heads/ssh'], { cwd: dir, ...own })
  assert.equal(await tip(ann, 'ann/code', 'ssh'), await git(['rev-parse', 'HEAD'], { cwd: dir }))
  await assert.rejects(git(['clone', '-q', ssh('ann/none'), join(site.dir, 'none')], own))
  const shell = own.ssh.split(' ')
  assert.throws(() => execFileSync(shell[0]!, [...shell.slice(1), 'git@127.0.0.1', 'cat', '/etc/passwd'], { stdio: 'pipe' }))

  const deploy = key('deploy')
  await ann('POST', `${R}/tokens`, { name: 'server', role: 'read', publicKey: deploy.text })
  await git(['ls-remote', ssh()], deploy)
  await assert.rejects(git(['push', 'origin', 'HEAD:refs/heads/no'], { cwd: dir, ...deploy }), /can't push/)
  await assert.rejects(git(['ls-remote', ssh()], key('stranger')), /Permission denied/)
})

test('a push that says so closes the issue; a renamed repository keeps its old address', async () => {
  const { number } = await ann('POST', `${R}/issues`, { title: 'Typo' })
  const dir = join(site.dir, 'http')
  await git(['pull', '-q', '--ff-only', 'origin', 'main'], { cwd: dir })
  writeFileSync(join(dir, 'typo'), 'x')
  await git(['add', '-A'], { cwd: dir })
  await git(['commit', '-qm', `Fixes #${number}`], { cwd: dir })
  await git(['push', '-q', 'origin', 'HEAD:main'], { cwd: dir })
  await until(async () => JSON.stringify((await ann('GET', `${R}/issues?state=closed`)).issues).includes('Typo'), 'the issue closed')
  await ann('POST', `${R}/transfer`, { owner: 'ann', name: 'renamed' })
  assert.match(await git(['ls-remote', http(token)]), /refs\/heads\/main/)
  assert.equal((await ann('GET', R)).name, 'renamed')
})

test('a repository that can\'t move whole stays where it is, its wiki too', async () => {
  await ann('POST', `${R}/wiki`, { title: 'Home', content: 'Hello' })
  // Folders no repository has: the wiki's place taken, then the repository's.
  for (const taken of ['moved.wiki.git', 'gone.git']) {
    mkdirSync(join(site.dir, 'data/repos/ann', taken, 'left'), { recursive: true })
    await assert.rejects(ann('POST', `${R}/transfer`, { owner: 'ann', name: taken.split('.')[0] }), { status: 409 })
    assert.match(await git(['ls-remote', http(token, 'ann/renamed')]), /refs\/heads\/main/)
    assert.match((await ann('GET', '/api/repos/ann/renamed/wiki/Home')).markdown, /Hello/)
  }
  await ann('POST', `${R}/transfer`, { owner: 'ann', name: 'elsewhere' })
  assert.match((await ann('GET', '/api/repos/ann/elsewhere/wiki/Home')).markdown, /Hello/)
})

test('a push to a repository that isn\'t there makes it, private, where one may; a clone then has its first branch', async () => {
  const dir = join(site.dir, 'fresh')
  await git(['init', '-q', '-b', 'trunk', dir])
  await change(dir, 'first.txt')
  await git(['push', http(token, 'ann/by-push'), 'trunk'], { cwd: dir })
  const made = await ann('GET', '/api/repos/ann/by-push')
  assert.deepEqual([made.private, made.defaultBranch], [true, 'trunk'])
  await assert.rejects(ben('GET', '/api/repos/ann/by-push'), { status: 404 })
  await git(['clone', '-q', http(token, 'ann/by-push'), `${dir}-clone`])
  assert.equal(readFileSync(join(`${dir}-clone`, 'first.txt'), 'utf8'), 'first.txt\n')

  const mine = key('mine')
  await ann('POST', '/api/me/keys', { key: mine.text })
  await git(['push', '-q', ssh('ann/by-ssh'), 'trunk'], { cwd: dir, ssh: mine.ssh })
  assert.equal((await ann('GET', '/api/repos/ann/by-ssh')).defaultBranch, 'trunk')

  // Not for someone else, by a name it can't have, with a token that only reads, by a repository's own key, or a fetch.
  const reader = (await ann('POST', '/api/me/tokens', { name: 'reader', scope: 'read' })).token
  const bens = (await ben('POST', '/api/me/tokens', { name: 'bens' })).token
  for (const url of [http(bens, 'ann/theirs', 'ben'), http(token, 'ann/x.wiki'), http(reader, 'ann/read')])
    await assert.rejects(git(['push', url, 'trunk'], { cwd: dir }), /not found/i, url)
  const deploy = key('deployer')
  const { login } = await ann('POST', '/api/repos/ann/by-push/tokens', { name: 'server', role: 'write', publicKey: deploy.text })
  for (const owner of ['ann', login])
    await assert.rejects(git(['push', ssh(`${owner}/sneaked`), 'trunk'], { cwd: dir, ssh: deploy.ssh }), /not found/i, owner)
  await assert.rejects(git(['ls-remote', http(token, 'ann/only-asked')]))
  await assert.rejects(ann('GET', '/api/repos/ann/only-asked'), { status: 404 })
})
