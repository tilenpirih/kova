export default defineEventHandler(event => {
  const user = requireUser(event)
  return all<{ id: number, name: string, createdAt: string, lastUsedAt: string | null }>(
    'SELECT id, name, created_at AS createdAt, last_used_at AS lastUsedAt FROM tokens WHERE user_id = ? ORDER BY id DESC',
    user.id,
  )
})
