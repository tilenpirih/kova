import type { H3Event } from 'h3'
import { one, run } from './db.ts'

// Fixed-window counters in the database: every worker (server/cluster.mjs) counts the same attempts, and a restart
// doesn't forgive them. Explicit imports: test/rateLimit.test.ts runs this with plain node.

/** Counts one call; returns the seconds until the window resets once `max` is exceeded, else 0. */
export function rateLimitHit(key: string, max: number, windowMs: number, now = Date.now()) {
  run('DELETE FROM rate_limits WHERE reset_at <= ?', now)
  const { count, resetAt } = one<{ count: number, resetAt: number }>(
    `INSERT INTO rate_limits (key, count, reset_at) VALUES (?, 1, ?)
     ON CONFLICT (key) DO UPDATE SET count = count + 1
     RETURNING count, reset_at AS resetAt`,
    key,
    now + windowMs,
  )!
  return count > max ? Math.ceil((resetAt - now) / 1000) : 0
}

/** 429 after `max` calls within `minutes` for this key (e.g. `login:1.2.3.4`). */
export function rateLimit(event: H3Event, key: string, max: number, minutes: number) {
  const retryAfter = rateLimitHit(key, max, minutes * 60_000)
  if (!retryAfter)
    return
  setResponseHeader(event, 'Retry-After', retryAfter)
  throw createError({ statusCode: 429, message: $t('Too many attempts. Try again in {count} min.', { count: Math.ceil(retryAfter / 60) }) })
}

// X-Forwarded-For is anyone's to write: it's believed only from a proxy on this machine or its network (nginx, Caddy,
// Docker's), and only its last entry, the address that proxy saw. Else a client sets a new one per sign-in attempt.
// ponytail: one proxy deep; behind two (a CDN, then nginx) limits count per CDN address. A trusted-hops setting then.
export function clientIp(event: H3Event) {
  const peer = event.node.req.socket.remoteAddress ?? 'unknown'
  const forwarded = getRequestHeader(event, 'x-forwarded-for')?.split(',').at(-1)?.trim()
  return forwarded && isInternalAddress(peer) ? forwarded : peer
}
