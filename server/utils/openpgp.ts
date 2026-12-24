import type { webcrypto } from 'node:crypto'
import { Buffer } from 'node:buffer'
import { createHash, createPublicKey, verify } from 'node:crypto'

// Enough of OpenPGP (RFC 9580, and 4880 before it) to check commits signed with GPG, git's default: which keys of a
// public key someone pastes in may sign, and whether one of them made a signature. RSA, ECDSA on NIST's curves and
// Ed25519, version 4, which is everything GnuPG makes for signing unless it's asked for something else. No Nitro
// auto-imports: test/openpgp.test.ts runs it with plain node, against gpg itself.
// ponytail: no version 6 keys, DSA, Brainpool or X.509; commits signed with those only say they're signed.

type JsonWebKey = webcrypto.JsonWebKey

/** Of a public key: one that signs, the primary itself or a subkey. */
export interface PgpSigningKey {
  /** The last 16 digits of the fingerprint, which every signature names. */
  keyId: string
  fingerprint: string
  /** node's own form of it. */
  jwk: JsonWebKey
  /** Unix seconds; a signature made outside of these isn't its. `until` null: it doesn't expire. */
  from: number
  until: number | null
}

export interface PgpPublicKey {
  /** The primary key's: 40 digits, upper case, as gpg prints it. */
  fingerprint: string
  /** "Ann Lee <ann@acme.com>", as the key's owner wrote them, the primary one first. */
  names: string[]
  /** Its owner took it back: nothing signs with it any more. */
  revoked: boolean
  signing: PgpSigningKey[]
}

/** A detached signature, read but not checked: that takes the key. */
export interface PgpSignature {
  /** The key's that made it, as it says; null: it doesn't. */
  keyId: string | null
  /** Unix seconds. */
  created: number
  algorithm: number
  hash: string
  /** What was signed: the document and the signature's own fields after it. */
  signed: Buffer
  value: Buffer[]
}

export class PgpError extends Error {}

/** What's between an armoured block's lines. By lines, not a pattern: a commit's header can be any length of anything. */
function dearmor(text: string, kind: string) {
  const lines = text.split('\n').map(l => l.trim())
  const from = lines.indexOf(`-----BEGIN PGP ${kind}-----`)
  const to = lines.indexOf(`-----END PGP ${kind}-----`, from)
  if (from < 0 || to < 0)
    return undefined
  const inside = lines.slice(from + 1, to)
  // After its headers and the empty line; the checksum at the end (=njUN) says nothing the signatures don't.
  return Buffer.from(inside.slice(inside.indexOf('') + 1).filter(l => !l.startsWith('=')).join(''), 'base64')
}

interface Packet { tag: number, body: Buffer }

/** The packets one after another; throws for what no key or signature has (a length left open, streamed parts). */
function packets(data: Buffer) {
  const found: Packet[] = []
  for (let at = 0; at < data.length;) {
    const head = data.readUInt8(at++)
    if (!(head & 0x80))
      throw new RangeError('not a packet')
    let tag = head & 0x3F
    let length: number
    if (head & 0x40) {
      const first = data.readUInt8(at++)
      if (first < 192)
        length = first
      else if (first < 224)
        length = ((first - 192) << 8) + data.readUInt8(at++) + 192
      else if (first === 255)
        [length, at] = [data.readUInt32BE(at), at + 4]
      else
        throw new RangeError('a partial length')
    }
    else {
      tag >>= 2
      const size = [1, 2, 4][head & 3]
      if (!size)
        throw new RangeError('an open length')
      length = data.readUIntBE(at, size)
      at += size
    }
    if (at + length > data.length)
      throw new RangeError('past the end')
    found.push({ tag, body: data.subarray(at, at += length) })
  }
  return found
}

/** Reads a packet's body from its start; throws past its end. */
function reader(data: Buffer, at = 0) {
  const take = (length: number) => {
    if (at + length > data.length)
      throw new RangeError('past the end')
    return data.subarray(at, at += length)
  }
  return {
    take,
    byte: () => take(1).readUInt8(),
    /** A number of any length, with its length in bits before it. */
    mpi: () => take(Math.ceil(take(2).readUInt16BE() / 8)),
    get at() { return at },
    get left() { return data.length - at },
  }
}

/** Numbers are written without their leading zeros; keys and signatures want them. */
const padded = (value: Buffer, size: number) => Buffer.concat([Buffer.alloc(Math.max(0, size - value.length)), value]).subarray(-size)

const CURVES: Record<string, { crv: string, size: number }> = {
  '2a8648ce3d030107': { crv: 'P-256', size: 32 },
  '2b81040022': { crv: 'P-384', size: 48 },
  '2b81040023': { crv: 'P-521', size: 66 },
}
const ED25519 = '2b06010401da470f01'
const [RSA, RSA_SIGN, ECDSA, EDDSA, ED25519_NEW] = [1, 3, 19, 22, 27]

interface Key { body: Buffer, created: number, algorithm: number, fingerprint: string, jwk?: JsonWebKey }

/** A (sub)key's packet. No `jwk`: one that can't sign, or of a kind that isn't read here. */
function readKey(body: Buffer): Key {
  const r = reader(body)
  if (r.byte() !== 4)
    throw new PgpError('version')
  const created = r.take(4).readUInt32BE()
  const algorithm = r.byte()
  const fingerprint = createHash('sha1').update(framed(body)).digest('hex').toUpperCase()
  const base64 = (value: Buffer) => value.toString('base64url')
  let jwk: JsonWebKey | undefined
  if (algorithm === RSA || algorithm === RSA_SIGN) {
    const [n, e] = [r.mpi(), r.mpi()]
    // Shorter ones have been broken.
    if (n.length >= 256)
      jwk = { kty: 'RSA', n: base64(n), e: base64(e) }
  }
  else if (algorithm === ECDSA) {
    const curve = CURVES[r.take(r.byte()).toString('hex')]
    const point = r.mpi()
    if (curve && point[0] === 4 && point.length === 1 + 2 * curve.size)
      jwk = { kty: 'EC', crv: curve.crv, x: base64(point.subarray(1, 1 + curve.size)), y: base64(point.subarray(1 + curve.size)) }
  }
  else if (algorithm === EDDSA) {
    const oid = r.take(r.byte()).toString('hex')
    const point = r.mpi()
    if (oid === ED25519 && point[0] === 0x40 && point.length === 33)
      jwk = { kty: 'OKP', crv: 'Ed25519', x: base64(point.subarray(1)) }
  }
  else if (algorithm === ED25519_NEW) {
    jwk = { kty: 'OKP', crv: 'Ed25519', x: base64(r.take(32)) }
  }
  return { body, created, algorithm, fingerprint, jwk }
}

/** A key as signatures over it take it. */
function framed(body: Buffer) {
  const head = Buffer.from([0x99, 0, 0])
  head.writeUInt16BE(body.length, 1)
  return Buffer.concat([head, body])
}

/** And a name. */
function named(body: Buffer) {
  const head = Buffer.from([0xB4, 0, 0, 0, 0])
  head.writeUInt32BE(body.length, 1)
  return Buffer.concat([head, body])
}

const HASHES: Record<number, string> = { 2: 'sha1', 8: 'sha256', 9: 'sha384', 10: 'sha512', 11: 'sha224' }
// The subpackets there are; an unknown one marked critical makes the signature mean something this doesn't know of.
const KNOWN = new Set([2, 3, 4, 5, 6, 7, 9, 11, 16, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32, 33, 34, 35, 39])

interface Signature {
  type: number
  algorithm: number
  hash: string
  created: number
  keyId: string | null
  /** What the key it's on may do (0x02: sign), when it says. */
  flags?: number
  /** Seconds after the key was made that it expires. */
  expires?: number
  primaryName: boolean
  /** The subkey's own signature, that it belongs to this primary key. */
  back?: Buffer
  /** Its own fields, which are signed too. */
  trailer: Buffer
  value: Buffer[]
}

function readSignature(body: Buffer): Signature {
  const r = reader(body)
  if (r.byte() !== 4)
    throw new PgpError('version')
  const [type, algorithm, hash] = [r.byte(), r.byte(), HASHES[r.byte()]]
  if (!hash)
    throw new PgpError('hash')
  const found: Omit<Signature, 'trailer' | 'value'> = { type, algorithm, hash, created: 0, keyId: null, primaryName: false }
  const fields = (data: Buffer, signed: boolean) => {
    const sub = reader(data)
    while (sub.left) {
      const first = sub.byte()
      const length = first < 192 ? first : first < 255 ? ((first - 192) << 8) + sub.byte() + 192 : sub.take(4).readUInt32BE()
      const field = sub.take(length)
      const kind = field.readUInt8() & 0x7F
      const value = field.subarray(1)
      // Who made it is a hint, and a back signature holds by itself; the rest only counts signed.
      if (kind === 16 && value.length === 8)
        found.keyId ??= value.toString('hex').toUpperCase()
      else if (kind === 33 && value[0] === 4)
        found.keyId = value.subarray(-8).toString('hex').toUpperCase()
      else if (kind === 32)
        found.back ??= value
      if (!signed)
        continue
      if (field[0]! & 0x80 && !KNOWN.has(kind))
        throw new PgpError('critical')
      if (kind === 2)
        found.created = value.readUInt32BE()
      else if (kind === 9)
        found.expires = value.readUInt32BE()
      else if (kind === 27)
        found.flags = value[0] ?? 0
      else if (kind === 25)
        found.primaryName = !!value[0]
    }
  }
  fields(r.take(r.take(2).readUInt16BE()), true)
  const signed = body.subarray(0, r.at)
  fields(r.take(r.take(2).readUInt16BE()), false)
  // The hash's first two bytes, to tell a wrong one early.
  r.take(2)
  const end = Buffer.from([4, 0xFF, 0, 0, 0, 0])
  end.writeUInt32BE(signed.length, 2)
  const value = algorithm === ED25519_NEW ? [r.take(64)] : algorithm === RSA || algorithm === RSA_SIGN ? [r.mpi()] : [r.mpi(), r.mpi()]
  return { ...found, trailer: Buffer.concat([signed, end]), value }
}

/** Whether `key` signed exactly this. */
function holds(key: JsonWebKey, { algorithm, hash, value, signed }: Pick<PgpSignature, 'algorithm' | 'hash' | 'value' | 'signed'>) {
  try {
    const publicKey = createPublicKey({ key, format: 'jwk' })
    if (key.kty === 'RSA')
      return (algorithm === RSA || algorithm === RSA_SIGN) && verify(hash, signed, publicKey, padded(value[0]!, Buffer.from(key.n!, 'base64url').length))
    if (key.kty === 'EC') {
      const { size } = Object.values(CURVES).find(c => c.crv === key.crv)!
      return algorithm === ECDSA && verify(hash, signed, { key: publicKey, dsaEncoding: 'ieee-p1363' }, Buffer.concat(value.map(n => padded(n, size))))
    }
    // OpenPGP signs the hash with it, not the document.
    const digest = createHash(hash).update(signed).digest()
    return (algorithm === EDDSA || algorithm === ED25519_NEW) && verify(null, digest, publicKey, algorithm === EDDSA ? Buffer.concat(value.map(n => padded(n, 32))) : value[0]!)
  }
  catch {
    return false
  }
}

/**
 * The public key someone pasted (`gpg --armor --export`): whose it says it is, and the keys in it that sign. Undefined:
 * it isn't one. Only what the key itself vouches for counts: a subkey has to have signed the primary key back, or
 * anyone could put someone else's under their own.
 */
export function readPgpKey(armored: string): PgpPublicKey | undefined {
  const data = dearmor(armored, 'PUBLIC KEY BLOCK')
  if (!data)
    return undefined
  let parts: Packet[]
  let primary: Key
  try {
    parts = packets(data)
    if (parts[0]?.tag !== 6)
      return undefined
    primary = readKey(parts[0].body)
  }
  catch {
    return undefined
  }
  // Several exported at once: the first, not a mix of them.
  const end = parts.findIndex((p, i) => i > 0 && p.tag === 6)
  if (end > 0)
    parts = parts.slice(0, end)

  // Each signature is of the name or subkey before it, and of the primary key itself before those.
  let on: { name: string, body: Buffer } | Key | undefined
  let revoked = false
  const own: Signature[] = []
  const names = new Map<string, { created: number, primary: boolean }>()
  const subkeys = new Map<Key, Signature[]>()
  for (const { tag, body } of parts.slice(1)) {
    try {
      if (tag === 13) {
        on = { name: body.toString().trim(), body }
      }
      else if (tag === 14) {
        on = undefined
        const key = readKey(body)
        on = key
        subkeys.set(key, [])
      }
      else if (tag === 2) {
        const signature = readSignature(body)
        const { type, trailer, created } = signature
        // Other people's signatures, which a well-known key has thousands of, aren't worked through.
        if (signature.keyId && signature.keyId !== primary.fingerprint.slice(-16))
          continue
        const by = (...signed: Buffer[]) => !!primary.jwk && holds(primary.jwk, { ...signature, signed: Buffer.concat([framed(primary.body), ...signed, trailer]) })
        if (type === 0x20 && by()) {
          revoked = true
        }
        else if (type === 0x1F && by()) {
          own.push(signature)
        }
        else if (on && 'name' in on && type >= 0x10 && type <= 0x13) {
          if (by(named(on.body))) {
            own.push(signature)
            if (created >= (names.get(on.name)?.created ?? 0))
              names.set(on.name, { created, primary: signature.primaryName })
          }
        }
        else if (on && 'name' in on && type === 0x30) {
          if (by(named(on.body)))
            names.delete(on.name)
        }
        else if (on && 'fingerprint' in on && (type === 0x18 || type === 0x28) && by(framed(on.body))) {
          subkeys.get(on)!.push(signature)
        }
      }
      else {
        // A photo, or what later versions add: its signatures aren't of the name before it.
        on = undefined
      }
    }
    catch {
      // One that isn't read here (another's in an old format, a kind of key not known): the rest still counts.
    }
  }

  const latest = (signatures: Signature[]) => signatures.reduce<Signature | undefined>((a, b) => !a || b.created >= a.created ? b : a, undefined)
  const signing: PgpSigningKey[] = []
  const mine = latest(own)
  if (mine && !revoked) {
    const ends = (key: Key, { expires }: Signature) => expires ? key.created + expires : null
    const until = ends(primary, mine)
    const add = (key: Key, by: Signature) => {
      // Expired together with its primary key.
      const last = [until, ends(key, by)].filter(e => e !== null)
      signing.push({ keyId: key.fingerprint.slice(-16), fingerprint: key.fingerprint, jwk: key.jwk!, from: key.created, until: last.length ? Math.min(...last) : null })
    }
    if (primary.jwk && (mine.flags ?? 2) & 2)
      add(primary, mine)
    for (const [key, signatures] of subkeys) {
      const binding = latest(signatures)
      if (!key.jwk || !binding || signatures.some(s => s.type === 0x28) || !((binding.flags ?? 0) & 2) || !binding.back)
        continue
      try {
        const back = readSignature(binding.back)
        if (back.type === 0x19 && holds(key.jwk, { ...back, signed: Buffer.concat([framed(primary.body), framed(key.body), back.trailer]) }))
          add(key, binding)
      }
      catch {}
    }
  }
  return {
    fingerprint: primary.fingerprint,
    names: [...names].sort(([, a], [, b]) => Number(b.primary) - Number(a.primary)).map(([name]) => name),
    revoked,
    signing,
  }
}

/** A commit's or tag's detached signature (`gpg -bsau`, as git asks for it) of `document`. Undefined: not one git makes. */
export function readPgpSignature(armored: string, document: Buffer): PgpSignature | undefined {
  try {
    const data = dearmor(armored, 'SIGNATURE')
    const packet = data && packets(data)[0]
    if (packet?.tag !== 2)
      return undefined
    const { type, keyId, created, algorithm, hash, trailer, value } = readSignature(packet.body)
    // SHA-1 no longer says a document is the one that was signed: two can be made with the same one.
    return type === 0 && hash !== 'sha1' ? { keyId, created, algorithm, hash, value, signed: Buffer.concat([document, trailer]) } : undefined
  }
  catch {
    return undefined
  }
}

/** Whether this key made the signature, while it could. */
export function checkPgpSignature(signature: PgpSignature, key: Pick<PgpSigningKey, 'jwk' | 'from' | 'until'>) {
  return signature.created >= key.from && (key.until === null || signature.created < key.until) && holds(key.jwk, signature)
}
