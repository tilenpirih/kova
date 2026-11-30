/** Invites not taken up yet, newest first. */
export default defineEventHandler(event => {
  requireAdmin(event)
  return all<{ id: number, email: string, isAdmin: number, invitedBy: string | null, createdAt: string, expiresAt: string }>(
    `SELECT l.id, l.email, l.is_admin AS isAdmin, u.name AS invitedBy, l.created_at AS createdAt, l.expires_at AS expiresAt
     FROM user_links l LEFT JOIN users u ON u.id = l.created_by
     WHERE l.kind = 'invite' AND l.used_at IS NULL AND l.expires_at > ? ORDER BY l.id DESC`,
    now(),
  ).map(i => ({ ...i, isAdmin: !!i.isAdmin }))
})
