import type { ScryptOptions } from 'node:crypto'
import { Buffer } from 'node:buffer'
import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto'

// scrypt from node:crypto: no native bcrypt build. N=2^14, r=8, p=5 is one of OWASP's equivalent
// settings and needs 16 MiB, under Node's default maxmem. Parameters are stored in the hash, so they
// can be raised later without breaking existing passwords.
const PARAMS = { N: 2 ** 14, r: 8, p: 5 }
const KEY_LENGTH = 64

function derive(password: string, salt: Buffer, length: number, options: ScryptOptions) {
  return new Promise<Buffer>((resolve, reject) =>
    scrypt(password.normalize('NFKC'), salt, length, options, (err, key) => err ? reject(err) : resolve(key)))
}

export async function hashPassword(password: string) {
  const salt = randomBytes(16)
  const key = await derive(password, salt, KEY_LENGTH, PARAMS)
  return ['scrypt', PARAMS.N, PARAMS.r, PARAMS.p, salt.toString('base64'), key.toString('base64')].join('$')
}

let dummyHash: Promise<string> | undefined

/** `stored` may be missing (unknown email, Google-only account): we still hash, so timing doesn't reveal which emails exist. */
export async function verifyPassword(password: string, stored: string | null | undefined) {
  const [alg, N, r, p, salt, key] = (stored ?? await (dummyHash ??= hashPassword(''))).split('$')
  if (alg !== 'scrypt' || !salt || !key)
    return false
  const expected = Buffer.from(key, 'base64')
  const actual = await derive(password, Buffer.from(salt, 'base64'), expected.length, { N: Number(N), r: Number(r), p: Number(p) })
  return timingSafeEqual(actual, expected) && stored != null
}
