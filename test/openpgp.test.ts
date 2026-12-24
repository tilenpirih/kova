import assert from 'node:assert/strict'
import { Buffer } from 'node:buffer'
import { execFileSync, spawnSync } from 'node:child_process'
import { createHash, sign as edSign, generateKeyPairSync } from 'node:crypto'
import { chmodSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, it } from 'node:test'
import { checkPgpSignature, readPgpKey, readPgpSignature } from '../server/utils/openpgp.ts'

// A short path: gpg-agent's socket is in it, and those hold about a hundred characters.
const home = mkdtempSync(join(tmpdir(), 'kpgp-'))
chmodSync(home, 0o700)
const env = { PATH: process.env.PATH, GNUPGHOME: home, LANG: 'C' }
const skip = spawnSync('gpg', ['--version']).error ? 'gpg is not installed' : false
after(() => {
  spawnSync('gpgconf', ['--kill', 'all'], { env })
  rmSync(home, { recursive: true, force: true })
})
const gpg = (args: string[], input?: string | Buffer) => execFileSync('gpg', ['--batch', '--yes', '--pinentry-mode', 'loopback', '--passphrase', '', ...args], { env, input, encoding: 'utf8', stdio: ['pipe', 'pipe', 'ignore'] })
/** A key made as `gpg --quick-gen-key` does; its fingerprint. */
function make(name: string, algorithm: string, usage = 'sign', expires = 'never', extra: string[] = []) {
  gpg([...extra, '--quick-gen-key', name, algorithm, usage, expires])
  return gpg(['--list-keys', '--with-colons', name]).match(/^fpr:+(\w+):/m)![1]!
}
const exported = (fingerprint: string) => readPgpKey(gpg(['--armor', '--export', fingerprint]))
const text = Buffer.from('tree 0\nauthor Ann\n\nČšž\n')
const sign = (key: string, ...extra: string[]) => gpg(['--local-user', key, ...extra, '-bsa'], text)

it('every kind of key gpg signs with: read, and its signatures hold for this document alone', { skip }, () => {
  for (const algorithm of ['ed25519', 'rsa2048', 'rsa3072', 'nistp256', 'nistp384', 'nistp521']) {
    const fingerprint = make(`Ann ${algorithm} <${algorithm}@acme.com>`, algorithm)
    const key = exported(fingerprint)!
    assert.equal(key.fingerprint, fingerprint)
    assert.deepEqual(key.names, [`Ann ${algorithm} <${algorithm}@acme.com>`])
    assert.deepEqual(key.signing.map(k => [k.fingerprint, k.until]), [[fingerprint, null]], algorithm)
    const signature = readPgpSignature(sign(fingerprint), text)!
    assert.equal(signature.keyId, fingerprint.slice(-16))
    assert.equal(checkPgpSignature(signature, key.signing[0]!), true, algorithm)
    assert.equal(checkPgpSignature(readPgpSignature(sign(fingerprint), Buffer.from('tree 1\n'))!, key.signing[0]!), false)
  }
  const [a, b] = ['ed25519@acme.com', 'nistp256@acme.com'].map(n => exported(n)!)
  assert.equal(checkPgpSignature(readPgpSignature(sign('ed25519@acme.com'), text)!, b!.signing[0]!), false)
  // Two exported at once: the first one's, with nothing of the second.
  const both = readPgpKey(gpg(['--armor', '--export', 'ed25519@acme.com', 'nistp256@acme.com']))!
  assert.equal(both.signing.length, 1)
  assert.ok([a!.fingerprint, b!.fingerprint].includes(both.fingerprint))
})

it('a primary key that only certifies, with a signing subkey; expired, revoked', { skip }, () => {
  const fingerprint = make('Bo <bo@acme.com>', 'ed25519', 'cert', '2y')
  assert.deepEqual(exported(fingerprint)!.signing, [])
  gpg(['--quick-add-key', fingerprint, 'cv25519', 'encr', '1y'])
  gpg(['--quick-add-key', fingerprint, 'nistp256', 'sign', '1y'])
  const key = exported(fingerprint)!
  assert.equal(key.signing.length, 1)
  const [sub] = key.signing
  assert.notEqual(sub!.fingerprint, fingerprint)
  assert.ok(Math.abs(sub!.until! - sub!.from - 365 * 86400) <= 86400)
  const signature = readPgpSignature(sign(fingerprint), text)!
  assert.equal(signature.keyId, sub!.keyId)
  assert.equal(checkPgpSignature(signature, sub!), true)
  assert.equal(checkPgpSignature({ ...signature, created: sub!.until! }, sub!), false)
  assert.equal(checkPgpSignature({ ...signature, created: sub!.from - 1 }, sub!), false)
  // The primary's expiry ends its subkeys too, and a later signature of its own moves it.
  gpg(['--quick-set-expire', fingerprint, '30d'])
  assert.ok(exported(fingerprint)!.signing[0]!.until! < sub!.from + 32 * 86400)
  // Revoked, with the certificate gpg makes for each key (its first line is held back by a colon).
  const revocation = execFileSync('sed', ['s/^:-----/-----/', join(home, 'openpgp-revocs.d', `${fingerprint}.rev`)], { encoding: 'utf8' })
  gpg(['--import'], revocation)
  const gone = exported(fingerprint)!
  assert.equal(gone.revoked, true)
  assert.deepEqual(gone.signing, [])
})

it('someone else\'s signing subkey under one\'s own key doesn\'t count', { skip }, () => {
  const theirs = make('Victim <v@acme.com>', 'ed25519')
  gpg(['--quick-add-key', theirs, 'ed25519', 'sign'])
  assert.equal(exported(theirs)!.signing.length, 2)
  const packets = Buffer.from(gpg(['--armor', '--export', theirs]).split('\n\n')[1]!.split('\n').filter(l => !/^[=-]/.test(l)).join(''), 'base64')
  const at = packets.indexOf(Buffer.from([0xB8, 0x33]))
  assert.ok(at > 0)
  const stolen = packets.subarray(at + 2, at + 2 + 0x33)

  // Mallory's key, made here: gpg wouldn't sign what follows.
  const { publicKey, privateKey } = generateKeyPairSync('ed25519')
  const packet = (tag: number, body: Buffer) => Buffer.concat([Buffer.from([0xC0 | tag, 0xFF, 0, 0, body.length >> 8, body.length & 255]), body])
  const key = (body: Buffer) => Buffer.concat([Buffer.from([0x99, 0, body.length]), body])
  const point = Buffer.from(publicKey.export({ format: 'jwk' }).x!, 'base64url')
  const body = (raw: Buffer) => Buffer.concat([Buffer.from([4, 0x60, 0, 0, 0, 27]), raw])
  const primary = body(point)
  const now = Buffer.alloc(4)
  now.writeUInt32BE(Math.floor(Date.now() / 1000))
  let signer = privateKey
  const signature = (type: number, signed: Buffer, back?: Buffer) => {
    const embedded = back ? Buffer.concat([Buffer.from([0xFF, 0, 0, 0, back.length + 1, 32]), back]) : Buffer.alloc(0)
    const fields = Buffer.concat([Buffer.from([5, 2]), now, Buffer.from([2, 27, 3]), embedded])
    const head = Buffer.concat([Buffer.from([4, type, 27, 8, fields.length >> 8, fields.length & 255]), fields])
    const digest = createHash('sha256').update(Buffer.concat([signed, head, Buffer.from([4, 0xFF, 0, 0, head.length >> 8, head.length & 255])])).digest()
    return Buffer.concat([head, Buffer.from([0, 0, digest[0]!, digest[1]!]), edSign(null, digest, signer)])
  }
  const name = Buffer.from('Mallory <m@acme.com>')
  const start = [packet(6, primary), packet(13, name), packet(2, signature(0x13, Buffer.concat([key(primary), Buffer.from([0xB4, 0, 0, 0, name.length]), name])))]
  const armored = (...more: Buffer[]) => `-----BEGIN PGP PUBLIC KEY BLOCK-----\n\n${Buffer.concat([...start, ...more]).toString('base64')}\n-----END PGP PUBLIC KEY BLOCK-----`
  const signing = (...more: Buffer[]) => readPgpKey(armored(...more))!.signing.length
  assert.equal(signing(), 1)
  const pair = (sub: Buffer) => Buffer.concat([key(primary), key(sub)])
  // Bound by Mallory alone; and with a "back signature" that isn't the subkey's.
  assert.equal(signing(packet(14, stolen), packet(2, signature(0x18, pair(stolen)))), 1)
  assert.equal(signing(packet(14, stolen), packet(2, signature(0x18, pair(stolen), signature(0x19, pair(stolen))))), 1)
  // The victim's own packets behind Mallory's.
  assert.equal(signing(packets.subarray(at)), 1)
  // One of Mallory's own, which signs back, does count: what's refused above isn't the test's own doing.
  const own = generateKeyPairSync('ed25519')
  const sub = body(Buffer.from(own.publicKey.export({ format: 'jwk' }).x!, 'base64url'))
  signer = own.privateKey
  const back = signature(0x19, pair(sub))
  signer = privateKey
  assert.equal(signing(packet(14, sub), packet(2, signature(0x18, pair(sub), back))), 2)
  assert.equal(signing(packet(14, sub), packet(2, signature(0x18, pair(sub)))), 1)
})

it('SHA-1 signatures and what isn\'t one', { skip }, () => {
  const key = make('Old <old@acme.com>', 'rsa2048')
  assert.equal(readPgpSignature(sign(key, '--digest-algo', 'SHA1'), text), undefined)
  // Of a text rather than of its bytes: not how git asks for one.
  assert.equal(readPgpSignature(sign(key, '--textmode'), text), undefined)
  const good = gpg(['--armor', '--export', key])
  // Cut short, or with a byte changed: nothing in it holds, and nothing throws.
  const bytes = Buffer.from(good.split('\n\n')[1]!.split('\n').filter(l => !/^[=-]/.test(l)).join(''), 'base64')
  const armored = (b: Buffer) => `-----BEGIN PGP PUBLIC KEY BLOCK-----\n\n${b.toString('base64')}\n-----END PGP PUBLIC KEY BLOCK-----`
  for (let at = 0; at < bytes.length; at++) {
    const changed = Buffer.from(bytes)
    changed[at] = changed[at]! ^ 0x55
    assert.ok(!readPgpKey(armored(changed))?.signing.some(k => k.fingerprint === key && at < 270), String(at))
    readPgpKey(armored(bytes.subarray(0, at)))
  }
})

it('not keys', () => {
  for (const no of ['', 'ssh-ed25519 AAAA', '-----BEGIN PGP PUBLIC KEY BLOCK-----', '-----BEGIN PGP PUBLIC KEY BLOCK-----\n\nAAAA\n-----END PGP PUBLIC KEY BLOCK-----', `-----BEGIN PGP PUBLIC KEY BLOCK-----${'\n'.repeat(200_000)}`])
    assert.equal(readPgpKey(no), undefined)
  assert.equal(readPgpSignature('-----BEGIN PGP SIGNATURE-----\n\niQ\n-----END PGP SIGNATURE-----', text), undefined)
})
