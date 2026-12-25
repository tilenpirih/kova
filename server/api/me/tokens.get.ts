import type { TokenScope } from '#shared/types/site'

export default defineEventHandler(event => {
  const user = requireUser(event)
  return all<{ id: number, name: string, scope: TokenScope, createdAt: string, lastUsedAt: string | null, expiresAt: string | null }>(
    'SELECT id, name, scope, created_at AS createdAt, last_used_at AS lastUsedAt, expires_at AS expiresAt FROM tokens WHERE user_id = ? ORDER BY id DESC',
    user.id,
  )
})
