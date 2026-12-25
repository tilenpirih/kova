import type { Repeat } from '#shared/types/issues'

/**
 * The next time an issue repeating since `from` (an ISO instant) comes back, the first one later than `now`: missed
 * ones (the server was off) are skipped, not opened at once. A month keeps the day, or the month's last one; count
 * from the first time, not the last, or the 31st becomes the 28th for good.
 */
export function nextRepeat(from: string, every: Repeat, now: string) {
  const start = new Date(from)
  const day = start.getUTCDate()
  let at = start
  for (let i = 1; at.toISOString() <= now; i++) {
    at = new Date(start)
    if (every === 'monthly') {
      at.setUTCDate(1)
      at.setUTCMonth(start.getUTCMonth() + i)
      const last = new Date(Date.UTC(at.getUTCFullYear(), at.getUTCMonth() + 1, 0)).getUTCDate()
      at.setUTCDate(Math.min(day, last))
    }
    else {
      at.setUTCDate(day + i * (every === 'weekly' ? 7 : 1))
    }
  }
  return at.toISOString().replace(/\.\d+Z$/, 'Z')
}
