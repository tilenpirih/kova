// dayjs's tz() builds an Intl formatter on every call (toLocaleString with a timeZone, ~60 µs): a blame of 200 hunks
// spent 14 ms of its render there. One kept formatter per zone gives the zone's offset at an instant instead, and
// dayjs's utcOffset does the rest (stores/dates.ts).
const formats = new Map<string, Intl.DateTimeFormat | null>()

/** Minutes `zone` is ahead of UTC at `ms`, daylight saving included; 0 for a zone Intl doesn't know. */
export function zoneOffset(ms: number, zone: string) {
  let format = formats.get(zone)
  if (format === undefined) {
    try {
      format = new Intl.DateTimeFormat('en-US', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' })
    }
    catch {
      format = null
    }
    formats.set(zone, format)
  }
  if (!format)
    return 0
  const p: Record<string, number> = {}
  for (const { type, value } of format.formatToParts(ms))
    p[type] = Number(value)
  // The wall clock there, read as if it were UTC, less the instant (to the second, as the parts are).
  return Math.round((Date.UTC(p.year!, p.month! - 1, p.day!, p.hour!, p.minute!, p.second!) - Math.floor(ms / 1000) * 1000) / 60_000)
}

/**
 * A wall-clock date and time in `zone` ('2026-03-29', '14:30') as the UTC instant, in ms: the offset at a first guess,
 * then at the instant that gives. A time the clocks skip (02:30 on the spring night) lands an hour on.
 */
export function wallToUtc(date: string, time: string, zone: string) {
  const [y = 0, m = 1, d = 1] = date.split('-').map(Number)
  const [h = 0, min = 0] = time.split(':').map(Number)
  const wall = Date.UTC(y, m - 1, d, h, min)
  return wall - zoneOffset(wall - zoneOffset(wall, zone) * 60_000, zone) * 60_000
}
