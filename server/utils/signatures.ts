import type { PgpSignature } from './openpgp.ts'
import { Buffer } from 'node:buffer'
import { createHash, verify } from 'node:crypto'
import ssh2 from 'ssh2'
import { gitRaw, memo } from './git.ts'
import { readPgpSignature } from './openpgp.ts'
import { fingerprint as fingerprintOf } from './ssh.ts'

// Commits signed with an SSH key (git's gpg.format = ssh): checked here, without ssh-keygen, against the keys people
// have in their settings (commitSignatures, signers.ts). The format is OpenSSH's PROTOCOL.sshsig. No Nitro
// auto-imports: test/signatures.test.ts runs it with plain node.
// GPG's don't carry their key, so they're only read here (openpgp.ts) and checked against the keys people have.
// ponytail: X.509 signatures only say they're there; they'd take a list of authorities to trust.

export interface CommitSignature {
  /** An SSH signature holds for this commit and this key; whose key it is, is another question. */
  valid: boolean
  /** The key's fingerprint, as ssh-keygen -l prints it; null for the kinds not read here. */
  fingerprint: string | null
  /** A GPG signature, still to be checked with its key. */
  pgp?: PgpSignature
  /** Who the commit says made it. */
  committerEmail: string
}

/** SSH's length-prefixed strings, one after another. */
function reader(data: Buffer) {
  let at = 0
  return () => {
    const length = data.readUInt32BE(at)
    const from = at + 4
    if (from + length > data.length)
      throw new RangeError('past the end')
    at = from + length
    return data.subarray(from, at)
  }
}
function sshString(value: Buffer | string) {
  const bytes = Buffer.from(value as string)
  const length = Buffer.alloc(4)
  length.writeUInt32BE(bytes.length)
  return Buffer.concat([length, bytes])
}

// A signature's algorithm: the hash node's verify takes, and an ECDSA number's length. No ssh-rsa: that's SHA-1.
const ALGORITHMS: Record<string, { key: string, hash: string | null, size?: number }> = {
  'ssh-ed25519': { key: 'ssh-ed25519', hash: null },
  'rsa-sha2-256': { key: 'ssh-rsa', hash: 'sha256' },
  'rsa-sha2-512': { key: 'ssh-rsa', hash: 'sha512' },
  'ecdsa-sha2-nistp256': { key: 'ecdsa-sha2-nistp256', hash: 'sha256', size: 32 },
  'ecdsa-sha2-nistp384': { key: 'ecdsa-sha2-nistp384', hash: 'sha384', size: 48 },
  'ecdsa-sha2-nistp521': { key: 'ecdsa-sha2-nistp521', hash: 'sha512', size: 66 },
}

/** An armored SSH signature of `payload`: its key's fingerprint, and whether it holds. Undefined: not one git makes. */
export function checkSshSignature(armored: string, payload: Buffer) {
  const base64 = /^-----BEGIN SSH SIGNATURE-----([\s\S]+)-----END SSH SIGNATURE-----\s*$/.exec(armored.trim())?.[1]
  if (!base64)
    return undefined
  try {
    const data = Buffer.from(base64, 'base64')
    if (data.toString('latin1', 0, 6) !== 'SSHSIG' || data.readUInt32BE(6) !== 1)
      return undefined
    const next = reader(data.subarray(10))
    const [publicKey, namespace, reserved, hash, signature] = [next(), next(), next(), next().toString(), next()]
    const fingerprint = fingerprintOf(publicKey)
    const type = reader(publicKey)().toString()
    const part = reader(signature)
    const algorithm = ALGORITHMS[part().toString()]
    if (namespace.toString() !== 'git' || !['sha256', 'sha512'].includes(hash) || algorithm?.key !== type)
      return { fingerprint, valid: false }
    const key = ssh2.utils.parseKey(`${type} ${publicKey.toString('base64')}`)
    if (key instanceof Error)
      return { fingerprint, valid: false }
    const signed = Buffer.concat([Buffer.from('SSHSIG'), sshString(namespace), sshString(reserved), sshString(hash), sshString(createHash(hash).update(payload).digest())])
    let blob = part()
    const { size } = algorithm
    if (size) {
      // r and s, numbers of any length, side by side in the length the curve has.
      const number = reader(blob)
      blob = Buffer.concat([number(), number()].map(n => Buffer.concat([Buffer.alloc(size), n]).subarray(-size)))
    }
    return { fingerprint, valid: verify(algorithm.hash, signed, { key: key.getPublicPEM(), ...(size && { dsaEncoding: 'ieee-p1363' as const }) }, blob) }
  }
  catch {
    return undefined
  }
}

/** A commit object's signature, checked; undefined when it has none. */
export function readSignature(raw: Buffer): CommitSignature | undefined {
  // Byte for byte: the message may be in any encoding, and the signature is of its bytes.
  const text = raw.toString('latin1')
  const end = text.indexOf('\n\n')
  const header = `${end < 0 ? text : text.slice(0, end)}\n`
  const found = /^gpgsig(?:-sha256)? (.*\n(?: .*\n)*)/m.exec(header)
  if (!found)
    return undefined
  const payload = Buffer.from(header.replace(/^gpgsig(?:-sha256)? .*\n(?: .*\n)*/gm, '') + (end < 0 ? '' : text.slice(end + 1)), 'latin1')
  const armored = found[1]!.replace(/^ /gm, '')
  const pgp = readPgpSignature(armored, payload)
  const ssh = pgp ? undefined : checkSshSignature(armored, payload)
  const committerEmail = Buffer.from(/^committer [^<\n]*<([^>\n]*)>/m.exec(header)?.[1] ?? '', 'latin1').toString()
  return { valid: false, fingerprint: null, ...ssh, ...(pgp && { pgp }), committerEmail }
}

const kept = memo<Map<string, CommitSignature>>(128)

/** The signatures among these commits (full SHAs), by SHA; kept, as commits don't change. */
export function signaturesOf(dir: string, shas: string[]) {
  return kept([dir, ...shas].join('\0'), async () => {
    const found = new Map<string, CommitSignature>()
    if (!shas.length)
      return found
    // "<sha> commit <size>\n<the commit>\n" for each.
    const out = await gitRaw(dir, ['cat-file', '--batch'], { input: `${shas.join('\n')}\n` })
    for (let at = 0; at < out.length;) {
      const line = out.indexOf(10, at)
      const [sha = '', type, size] = out.toString('latin1', at, line).split(' ')
      at = line + 1
      if (type === 'missing')
        continue
      const signature = type === 'commit' && readSignature(out.subarray(at, at + Number(size)))
      if (signature)
        found.set(sha, signature)
      at += Number(size) + 1
    }
    return found
  })
}
