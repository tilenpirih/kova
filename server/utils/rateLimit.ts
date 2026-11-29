import type { H3Event } from 'h3'

// Fixed-window counters in memory (from TIM).
// ponytail: per process; counts reset on restart. Fine for one instance, which this is built to be.
const windows = new Map<string, { count: number, resetAt: number }>()

/** Counts one call; returns the seconds until the window resets once `max` is exceeded, else 0. */
export function rateLimitHit(key: string, max: number, windowMs: number, now = Date.now()) {
  // Keep the map small: drop finished windows now and then.
  if (windows.size > 10_000) {
    for (const [k, w] of windows) {
      if (w.resetAt <= now)
        windows.delete(k)
    }
  }
  let window = windows.get(key)
  if (!window || window.resetAt <= now)
    windows.set(key, window = { count: 0, resetAt: now + windowMs })
  return ++window.count > max ? Math.ceil((window.resetAt - now) / 1000) : 0
}

/** 429 after `max` calls within `minutes` for this key (e.g. `login:1.2.3.4`). */
export function rateLimit(event: H3Event, key: string, max: number, minutes: number) {
  const retryAfter = rateLimitHit(key, max, minutes * 60_000)
  if (!retryAfter)
    return
  setResponseHeader(event, 'Retry-After', retryAfter)
  throw createError({ statusCode: 429, statusMessage: `Too many attempts. Try again in ${Math.ceil(retryAfter / 60)} min.` })
}

export const clientIp = (event: H3Event) => getRequestIP(event, { xForwardedFor: true }) ?? 'unknown'
