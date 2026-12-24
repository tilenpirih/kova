export default defineEventHandler(event => {
  requireAdmin(event)
  return all<{ id: number, name: string, email: string, isAdmin: number, twoFactor: number, disabled: number, createdAt: string, repos: number }>(
    `SELECT u.id, u.name, u.email, u.is_admin AS isAdmin, u.totp_enabled_at IS NOT NULL AS twoFactor, u.disabled_at IS NOT NULL AS disabled, u.created_at AS createdAt,
       (SELECT count(*) FROM repos r WHERE r.owner_id = u.id) AS repos
     FROM users u WHERE u.kind = 'user' AND ${NOT_BOT} ORDER BY u.name`,
  ).map(u => ({ ...u, isAdmin: !!u.isAdmin, twoFactor: !!u.twoFactor, disabled: !!u.disabled }))
})
