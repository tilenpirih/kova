/** Users whose name, or a word of their full name, starts with `?q=`, for pickers (members, assignees). Signed-in users only. */
export default defineEventHandler(event => {
  requireUser(event)
  const q = String(getQuery(event).q ?? '')
  const [starts, start] = holds('name', q, '')
  const [called, word] = holds(`' ' || full_name`, q, '% ')
  return all<{ name: string, fullName: string }>(
    `SELECT name, full_name AS fullName FROM users u WHERE kind = 'user' AND disabled_at IS NULL AND ${NOT_BOT} AND (${starts} OR ${called}) ORDER BY name LIMIT 20`,
    ...start,
    ...word,
  )
})
