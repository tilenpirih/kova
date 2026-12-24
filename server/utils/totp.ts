import { Buffer } from 'node:buffer'
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto'

// TOTP (RFC 6238) from node:crypto, as in TIM: HMAC-SHA1, 6 digits, 30 s steps, what every authenticator app uses.
// test/totp.test.ts checks it against the RFC's vectors.
const STEP_SECONDS = 30
const BASE32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'

function toBase32(bytes: Buffer) {
  let bits = ''
  for (const byte of bytes)
    bits += byte.toString(2).padStart(8, '0')
  return (bits.match(/.{1,5}/g) ?? []).map(chunk => BASE32[Number.parseInt(chunk.padEnd(5, '0'), 2)]).join('')
}

function fromBase32(text: string) {
  const bits = [...text.toUpperCase()].map(char => BASE32.indexOf(char).toString(2).padStart(5, '0')).join('')
  return Buffer.from((bits.match(/.{8}/g) ?? []).map(byte => Number.parseInt(byte, 2)))
}

/** 160 random bits, base32 as authenticator apps expect it. */
export const newTotpSecret = () => toBase32(randomBytes(20))

/** What the setup QR code encodes: the app shows "<site> (<account>)" and adds the secret. */
export function totpUri(secret: string, site: string, account: string) {
  const issuer = encodeURIComponent(site)
  return `otpauth://totp/${issuer}:${encodeURIComponent(account)}?secret=${secret}&issuer=${issuer}`
}

export function totpCode(secret: string, step: number) {
  const counter = Buffer.alloc(8)
  counter.writeBigUInt64BE(BigInt(step))
  const hmac = createHmac('sha1', fromBase32(secret)).update(counter).digest()
  const offset = hmac[hmac.length - 1]! & 0xF
  return String((hmac.readUInt32BE(offset) & 0x7FFFFFFF) % 1_000_000).padStart(6, '0')
}

/** The time step `code` belongs to: now, or one step either side for a phone clock that drifts. */
export function totpStep(secret: string, code: string, now = Date.now()) {
  const current = Math.floor(now / 1000 / STEP_SECONDS)
  return [current - 1, current, current + 1].find(step =>
    /^\d{6}$/.test(code) && timingSafeEqual(Buffer.from(totpCode(secret, step)), Buffer.from(code)))
}

/**
 * Accepts a code once: its step must be newer than the last accepted one. The conditional update also stops two
 * parallel requests with the same code from both getting through. `secret` defaults to the enabled one.
 */
export function acceptTotpCode(userId: number, code: string, secret?: string) {
  const row = one<{ secret: string | null, last: number | null }>('SELECT totp_secret AS secret, totp_last_step AS last FROM users WHERE id = ?', userId)
  const key = secret ?? row?.secret
  const step = key ? totpStep(key, code.replace(/\s/g, '')) : undefined
  if (step === undefined || step <= (row?.last ?? -1))
    return false
  return run('UPDATE users SET totp_last_step = ? WHERE id = ? AND (totp_last_step IS NULL OR totp_last_step < ?)', step, userId, step).changes === 1
}
