import type { AddressInfo } from 'node:net'
import assert from 'node:assert/strict'
import { Buffer } from 'node:buffer'
import { execFile, execFileSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { promisify } from 'node:util'
import ssh2 from 'ssh2'

// patches/ssh2.patch: the post-quantum key exchange, between ssh2's own two sides and with the real ssh, and the keys it
// makes.
const PQ = 'mlkem768x25519-sha256'
const dir = mkdtempSync(join(tmpdir(), 'kova-ssh-'))
const user = ssh2.utils.generateKeyPairSync('ed25519')
const blob = randomBytes(3 << 20)
const used: string[] = []
const server = new ssh2.Server({ hostKeys: [ssh2.utils.generateKeyPairSync('ed25519').private] }, client => {
  client.on('error', () => {})
  client.on('handshake', negotiated => used.push(negotiated.kex))
  client.on('authentication', ctx => ctx.accept())
  // What a clone is to it: a command, and a few megabytes back.
  client.on('session', accept => accept().on('exec', take => {
    const stream = take()
    stream.write(blob, () => {
      stream.exit(0)
      stream.end()
    })
  }))
})
const port = () => (server.address() as AddressInfo).port

before(() => new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve)))
after(() => {
  server.close()
  rmSync(dir, { recursive: true, force: true })
})

function get(options: ssh2.ConnectConfig) {
  return new Promise<Buffer>((resolve, reject) => {
    const client = new ssh2.Client()
    client.on('error', reject).on('ready', () => client.exec('x', (error, stream) => {
      if (error)
        return reject(error)
      const got: Buffer[] = []
      stream.on('data', (data: Buffer) => got.push(data)).on('close', () => {
        client.end()
        resolve(Buffer.concat(got))
      })
    })).connect({ host: '127.0.0.1', port: port(), username: 'git', privateKey: user.private, ...options })
  })
}

// Unpatched, one in 256 came out a byte short: 2,000 without one is luck of 1 in 2,500.
test('every ed25519 key it makes can be read back', () => {
  for (let i = 0; i < 2000; i++)
    assert.ok(!(ssh2.utils.parseKey(ssh2.utils.generateKeyPairSync('ed25519').private) instanceof Error))
})

test('the post-quantum key exchange comes first, the older ones still work', async () => {
  assert.ok((await get({})).equals(blob))
  assert.equal(used.pop(), PQ)
  for (const kex of ['curve25519-sha256', 'ecdh-sha2-nistp256'] as const) {
    assert.ok((await get({ algorithms: { kex: [kex] } })).equals(blob))
    assert.equal(used.pop(), kex)
  }
})

test('with OpenSSH, its keys renewed on the way', async t => {
  let kinds = ''
  try {
    kinds = execFileSync('ssh', ['-Q', 'kex'], { encoding: 'utf8' })
  }
  catch {}
  if (!kinds.includes(PQ))
    return t.skip('no ssh, or one older than 9.9')
  writeFileSync(join(dir, 'key'), user.private, { mode: 0o600 })
  used.length = 0
  const { stdout, stderr } = await promisify(execFile)('ssh', ['-F', 'none', '-i', join(dir, 'key'), '-p', String(port()), '-o', 'IdentitiesOnly=yes', '-o', 'BatchMode=yes', '-o', 'StrictHostKeyChecking=no', '-o', `UserKnownHostsFile=${join(dir, 'known')}`, '-o', 'RekeyLimit=512K', 'git@127.0.0.1', 'x'], { encoding: 'buffer', maxBuffer: 16 << 20, timeout: 20_000 })
  assert.ok(stdout.equals(blob))
  assert.doesNotMatch(stderr.toString(), /post-quantum/)
  assert.ok(used.length > 1 && used.every(kex => kex === PQ), used.join())
})
