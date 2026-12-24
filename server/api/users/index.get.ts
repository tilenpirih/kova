/** Users whose name, or a word of their full name, starts with `?q=`, for pickers (members, assignees). Signed-in users only. */
export default defineEventHandler(event => {
  requireUser(event)
  const q = String(getQuery(event).q ?? '').replace(/[%_\\]/g, '\\$&')
  return all<{ name: string, fullName: string }>(
    `SELECT name, full_name AS fullName FROM users u WHERE kind = 'user' AND disabled_at IS NULL AND ${NOT_BOT} AND (name LIKE ? ESCAPE '\\' OR ' ' || full_name LIKE ? ESCAPE '\\') ORDER BY name LIMIT 20`,
    `${q}%`,
    `% ${q}%`,
  )
})
