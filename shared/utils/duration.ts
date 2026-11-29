/** 5400 → "1h 30m"; under a minute "0m"; with `seconds`, a running stopwatch's "1:30:05". */
export function formatDuration(total: number, { clock = false } = {}) {
  const s = Math.max(0, Math.round(total))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  if (clock)
    return `${h}:${String(m).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`
  return h ? `${h}h${m ? ` ${m}m` : ''}` : `${m}m`
}

/** What people type for a duration, in seconds: "1h 30m", "1h30", "90m", "90", "1.5h", "1:30". undefined if not one. */
export function parseDuration(text: string) {
  const t = text.trim().toLowerCase().replace(',', '.')
  const clock = /^(\d+):([0-5]\d)$/.exec(t)
  if (clock)
    return Number(clock[1]) * 3600 + Number(clock[2]) * 60
  const parts = /^(?:(\d+(?:\.\d+)?)\s*h)?\s*(?:(\d+)\s*m?)?$/.exec(t)
  if (!t || !parts || (!parts[1] && !parts[2]))
    return
  // A bare number is minutes.
  return Math.round(Number(parts[1] ?? 0) * 3600 + Number(parts[2] ?? 0) * 60)
}
