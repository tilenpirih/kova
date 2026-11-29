/** Stops the user's running stopwatch, if any: its seconds become the time since it started. */
export function stopTimer(userId: number, note = '') {
  const running = one<{ id: number, startedAt: string }>('SELECT id, started_at AS startedAt FROM time_entries WHERE user_id = ? AND seconds IS NULL', userId)
  if (!running)
    return
  // ponytail: a stopwatch left running over a weekend counts the weekend; cap or ask when that bites.
  const seconds = Math.max(1, Math.round((Date.now() - Date.parse(running.startedAt)) / 1000))
  run('UPDATE time_entries SET seconds = ?, note = coalesce(nullif(?, \'\'), note) WHERE id = ?', seconds, note, running.id)
}
