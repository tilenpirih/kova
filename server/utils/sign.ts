import { Buffer } from 'node:buffer'
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto'

// Short-lived tokens that any worker can check and nothing has to keep: `what.expires.mac`. server/cluster.mjs hands
// every worker the same key; a lone server makes its own. A new key each start, so no token outlives a restart.
// No Nitro auto-imports in this file: test/lfs.test.ts runs it with plain node.
const key = (globalThis as { kovaKey?: string }).kovaKey || randomBytes(32).toString('base64url')

const mac = (body: string) => createHmac('sha256', key).update(body).digest('base64url')

/** A token that says `what` (no dots in it) for `seconds`. */
export function signToken(what: string, seconds: number, now = Date.now()) {
  const body = `${what}.${now + seconds * 1000}`
  return `${body}.${mac(body)}`
}

/** What a token from signToken says while it holds; undefined for one that was made up, changed or has expired. */
export function readToken(token: string, now = Date.now()) {
  const parts = token.split('.')
  if (parts.length !== 3)
    return
  const [what, expires, given] = parts as [string, string, string]
  const want = Buffer.from(mac(`${what}.${expires}`))
  return want.length === Buffer.byteLength(given) && timingSafeEqual(want, Buffer.from(given)) && Number(expires) > now ? what : undefined
}
