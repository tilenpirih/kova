const relative = new Intl.RelativeTimeFormat('en', { numeric: 'auto' })
const UNITS = [['year', 31_536_000], ['month', 2_592_000], ['week', 604_800], ['day', 86_400], ['hour', 3600], ['minute', 60]] as const

/** "3 days ago", "last week". */
export function timeAgo(iso: string) {
  const seconds = (Date.parse(iso) - Date.now()) / 1000
  for (const [unit, size] of UNITS) {
    if (Math.abs(seconds) >= size)
      return relative.format(Math.round(seconds / size), unit)
  }
  return 'just now'
}

// Dates as the author's clock showed them, read off git's timestamp (2026-08-07T11:14:00+01:00) rather than converted
// to a time zone: the server's and the browser's can differ, and the page would render differently in each.

/** "2026-08-07 11:14 +01:00", for a title next to timeAgo. */
export const fullDate = (iso: string) => `${iso.slice(0, 16).replace('T', ' ')} ${iso.slice(19)}`

const day = new Intl.DateTimeFormat('en', { dateStyle: 'long', timeZone: 'UTC' })

/** "August 7, 2026": the author's day. */
export const authorDay = (iso: string) => day.format(new Date(`${iso.slice(0, 10)}T00:00:00Z`))
