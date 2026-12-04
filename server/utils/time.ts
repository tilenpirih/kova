/** Stops the user's running stopwatch, if any: its seconds become the time since it started. */
export function stopTimer(userId: number, note = '') {
  const running = one<{ id: number, startedAt: string }>('SELECT id, started_at AS startedAt FROM time_entries WHERE user_id = ? AND seconds IS NULL', userId)
  if (!running)
    return
  // ponytail: a stopwatch left running over a weekend counts the weekend; cap or ask when that bites.
  const seconds = Math.round((Date.now() - Date.parse(running.startedAt)) / 1000)
  // Under a minute it was started by mistake: kept, it showed as a 0m entry. A minute is also the least one added by hand.
  if (seconds < 60)
    return void run('DELETE FROM time_entries WHERE id = ?', running.id)
  run('UPDATE time_entries SET seconds = ?, note = coalesce(nullif(?, \'\'), note) WHERE id = ?', seconds, note, running.id)
}
