import { Buffer } from 'node:buffer'
import { createCipheriv, createECDH, createPrivateKey, generateKeyPairSync, hkdfSync, randomBytes, sign } from 'node:crypto'

// Web Push without a library: the message encrypted for the browser (RFC 8291, aes128gcm) and the server identified
// to the push service by a signed token (VAPID, RFC 8292). Plain node: test/webpush.test.ts checks it against the
// RFC's own example.

const b64url = (buf: Uint8Array) => Buffer.from(buf).toString('base64url')
function hkdf(salt: Uint8Array, ikm: Uint8Array, info: Uint8Array | string, length: number) {
  return Buffer.from(hkdfSync('sha256', ikm, salt, typeof info === 'string' ? Buffer.from(info) : info, length))
}

export interface PushKeys { p256dh: string, auth: string }

/**
 * The body of a push message for one subscription: salt, record size, the sender's public key, then the payload
 * encrypted with a key only that browser can derive. `asPrivate` and `salt` are random; the test pins them.
 */
export function encryptPush(payload: string, keys: PushKeys, { asPrivate, salt = randomBytes(16) }: { asPrivate?: Buffer, salt?: Buffer } = {}) {
  const uaPublic = Buffer.from(keys.p256dh, 'base64url')
  const auth = Buffer.from(keys.auth, 'base64url')
  const ecdh = createECDH('prime256v1')
  if (asPrivate)
    ecdh.setPrivateKey(asPrivate)
  else
    ecdh.generateKeys()
  const asPublic = ecdh.getPublicKey()
  const ikm = hkdf(auth, ecdh.computeSecret(uaPublic), Buffer.concat([Buffer.from('WebPush: info\0'), uaPublic, asPublic]), 32)
  const key = hkdf(salt, ikm, 'Content-Encoding: aes128gcm\0', 16)
  const nonce = hkdf(salt, ikm, 'Content-Encoding: nonce\0', 12)
  const cipher = createCipheriv('aes-128-gcm', key, nonce)
  // One record: the payload, then the delimiter of the last record (2), no padding.
  const encrypted = Buffer.concat([cipher.update(Buffer.concat([Buffer.from(payload), Buffer.from([2])])), cipher.final(), cipher.getAuthTag()])
  const header = Buffer.alloc(21)
  salt.copy(header)
  header.writeUInt32BE(4096, 16)
  header[20] = asPublic.length
  return Buffer.concat([header, asPublic, encrypted])
}

export interface Vapid { publicKey: string, privateKey: JsonWebKey }

/** A new key pair for this server: the public one (uncompressed point) is what browsers subscribe with. */
export function vapidKeys(): Vapid {
  const { privateKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' })
  const jwk = privateKey.export({ format: 'jwk' })
  return { publicKey: b64url(Buffer.concat([Buffer.from([4]), Buffer.from(jwk.x!, 'base64url'), Buffer.from(jwk.y!, 'base64url')])), privateKey: jwk }
}

/** The Authorization header for a push service (its origin): a signed token, valid twelve hours, and our public key. */
export function vapidAuth(endpoint: string, vapid: Vapid, subject: string, now = Date.now()) {
  const part = (o: object) => b64url(Buffer.from(JSON.stringify(o)))
  const unsigned = `${part({ typ: 'JWT', alg: 'ES256' })}.${part({ aud: new URL(endpoint).origin, exp: Math.floor(now / 1000) + 12 * 3600, sub: subject })}`
  const key = createPrivateKey({ key: vapid.privateKey, format: 'jwk' })
  const signature = sign('sha256', Buffer.from(unsigned), { key, dsaEncoding: 'ieee-p1363' })
  return `vapid t=${unsigned}.${b64url(signature)}, k=${vapid.publicKey}`
}
