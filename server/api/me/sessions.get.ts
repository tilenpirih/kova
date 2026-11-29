/** Every device signed in to this account, this one first. */
export default defineEventHandler(event => {
  const user = requireUser(event)
  return all<{ id: number, createdAt: string | null, lastSeenAt: string | null, userAgent: string, ip: string }>(
    `SELECT rowid AS id, created_at AS createdAt, last_seen_at AS lastSeenAt, user_agent AS userAgent, ip
     FROM sessions WHERE user_id = ? AND expires_at > ? ORDER BY last_seen_at DESC`,
    user.id,
    now(),
  )
    .map(s => ({ ...s, current: s.id === event.context.sessionId }))
    .sort((a, b) => Number(b.current) - Number(a.current))
})
