import assert from 'node:assert/strict'
import { Buffer } from 'node:buffer'
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, it } from 'node:test'
import { readSignature, signaturesOf } from '../server/utils/signatures.ts'

const root = mkdtempSync(join(tmpdir(), 'kova-sign-'))
after(() => rmSync(root, { recursive: true, force: true }))
// ENOENT: no OpenSSH on this machine.
const skip = spawnSync('ssh-keygen', ['-?']).error ? 'ssh-keygen is not installed' : false
const env = { PATH: process.env.PATH, HOME: root, GIT_CONFIG_NOSYSTEM: '1', GIT_AUTHOR_NAME: 'Ann', GIT_AUTHOR_EMAIL: 'ann@acme.com', GIT_COMMITTER_NAME: 'Čin', GIT_COMMITTER_EMAIL: 'cin@acme.com' }

it('commits signed with every kind of SSH key hold; a changed one doesn\'t', { skip }, async () => {
  const dir = join(root, 'repo')
  const git = (...args: string[]) => execFileSync('git', ['-C', dir, ...args], { env, encoding: 'utf8' }).trim()
  execFileSync('git', ['init', '-q', dir], { env })
  const keys = [['ed25519'], ['rsa', '-b', '2048'], ['ecdsa', '-b', '256'], ['ecdsa', '-b', '384'], ['ecdsa', '-b', '521']]
  const made = keys.map((type, i) => {
    const file = join(root, `key${i}`)
    execFileSync('ssh-keygen', ['-q', '-t', ...type, '-N', '', '-C', '', '-f', file])
    git('-c', 'gpg.format=ssh', '-c', `user.signingkey=${file}`, 'commit', '-q', '--allow-empty', '-S', '-m', `Signed ${type[0]}\n\nČšž, with a body\n\ngpgsig not a header`)
    return { sha: git('rev-parse', 'HEAD'), fingerprint: execFileSync('ssh-keygen', ['-l', '-f', `${file}.pub`], { encoding: 'utf8' }).split(' ')[1] }
  })
  git('commit', '-q', '--allow-empty', '-m', 'Not signed')
  const plain = git('rev-parse', 'HEAD')
  const found = await signaturesOf(join(dir, '.git'), [...made.map(m => m.sha), plain, '0'.repeat(40)])
  assert.equal(found.size, made.length)
  for (const { sha, fingerprint } of made)
    assert.deepEqual(found.get(sha), { valid: true, fingerprint, committerEmail: 'cin@acme.com' })

  const raw = execFileSync('git', ['-C', dir, 'cat-file', 'commit', made[0]!.sha], { env })
  assert.equal(readSignature(raw)?.valid, true)
  assert.equal(readSignature(Buffer.from(raw.toString().replace('with a body', 'with a bomb')))?.valid, false)
  // Someone else's key in a signature that isn't theirs.
  const other = readFileSync(join(root, 'key1.pub'), 'utf8').split(' ')[1]!
  assert.notEqual(readSignature(Buffer.from(raw.toString().replace(/U1NIU0lH[\w+/]{40}/, m => m.slice(0, 20) + other.slice(0, 28))))?.valid, true)
})

it('other signatures are there, but not checked', () => {
  const commit = (signature: string) => Buffer.from(`tree ${'0'.repeat(40)}\nauthor A <a@x.y> 1 +0000\ncommitter A <a@x.y> 1 +0000\n${signature}\nHi\n`)
  assert.deepEqual(readSignature(commit('gpgsig -----BEGIN PGP SIGNATURE-----\n \n iQ\n -----END PGP SIGNATURE-----\n')), { valid: false, fingerprint: null, committerEmail: 'a@x.y' })
  assert.deepEqual(readSignature(commit('gpgsig -----BEGIN SSH SIGNATURE-----\n AAAA\n -----END SSH SIGNATURE-----\n')), { valid: false, fingerprint: null, committerEmail: 'a@x.y' })
  assert.equal(readSignature(commit('')), undefined)
})
