// What people type in a date or time field, read in their format: '1.12.2026' (DD.MM.YYYY) → '2026-12-01',
// '9:30 pm' → '21:30'. Undefined when it isn't a real date or time.

/** A day typed in `format` (its YYYY, MM and DD in some order, any separators) as 'YYYY-MM-DD'. */
export function parseDay(text: string, format: string) {
  const parts = text.match(/\d+/g)
  const order = format.match(/YYYY|MM|DD/g)
  if (!parts || !order || parts.length !== 3)
    return undefined
  const at = (token: string) => Number(parts[order.indexOf(token)])
  const [year, month, day] = [at('YYYY'), at('MM'), at('DD')]
  const date = new Date(Date.UTC(year, month - 1, day))
  if (year < 1000 || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day)
    return undefined
  return date.toISOString().slice(0, 10)
}

/** A time ('9', '930', '9:30', '9.30', '9:30 pm', '21:30') as 'HH:mm'. */
export function parseTime(text: string) {
  const match = text.trim().toLowerCase().match(/^(\d{1,2})(?:[:.]?(\d{2}))?\s*([ap])?\.?m?\.?$/)
  if (!match)
    return undefined
  let hours = Number(match[1])
  const minutes = Number(match[2] ?? 0)
  if (match[3]) {
    if (hours < 1 || hours > 12)
      return undefined
    hours = hours % 12 + (match[3] === 'p' ? 12 : 0)
  }
  if (hours > 23 || minutes > 59)
    return undefined
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`
}
