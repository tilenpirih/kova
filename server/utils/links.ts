import { randomBytes } from 'node:crypto'

// One-use links sent by email (migration 24): an invite to make an account for an address, or a new password for an
// account. Only the token's hash is stored; the link is shown once, to the admin who made it, and emailed.

export interface UserLink {
  id: number
  kind: 'invite' | 'reset'
  email: string
  userId: number | null
  isAdmin: boolean
}

const DAYS = { invite: 7, reset: 1 }

/** A new link (replacing any open one of its kind for that address or account), as its URL. */
export function createLink(kind: 'invite' | 'reset', email: string, { userId = null, isAdmin = false, createdBy = null }: { userId?: number | null, isAdmin?: boolean, createdBy?: number | null } = {}) {
  const token = randomBytes(24).toString('base64url')
  transaction(() => {
    run('DELETE FROM user_links WHERE kind = ? AND used_at IS NULL AND (email = ? OR user_id = ?)', kind, email, userId ?? 0)
    insert(
      'INSERT INTO user_links (kind, token_hash, email, user_id, is_admin, created_by, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
      kind,
      hashToken(token),
      email,
      userId,
      Number(isAdmin),
      createdBy,
      new Date(Date.now() + DAYS[kind] * 86_400_000).toISOString(),
    )
  })
  return `${siteUrl()}/${kind}/${token}`
}

/** An unused, unexpired link of this kind by its token, or a 404 saying it's no good. */
export function openLink(token: string, kind: 'invite' | 'reset'): UserLink {
  const row = one<Omit<UserLink, 'isAdmin'> & { isAdmin: number }>(
    `SELECT id, kind, email, user_id AS userId, is_admin AS isAdmin FROM user_links
     WHERE token_hash = ? AND kind = ? AND used_at IS NULL AND expires_at > ?`,
    hashToken(token),
    kind,
    now(),
  )
  if (!row)
    throw createError({ statusCode: 404, message: t('This link has expired or was already used. Ask for a new one.') })
  return { ...row, isAdmin: !!row.isAdmin }
}

/** A link works once: of two who use it at the same moment, one is refused. */
export function markLinkUsed(id: number) {
  if (!run('UPDATE user_links SET used_at = ? WHERE id = ? AND used_at IS NULL', now(), id).changes)
    throw createError({ statusCode: 404, message: t('This link has expired or was already used. Ask for a new one.') })
}
