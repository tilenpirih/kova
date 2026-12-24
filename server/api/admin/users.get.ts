const PER_PAGE = 50

/** The site's people by name, a page at a time (?page=, from 1); ?q= in their name, full name or email. */
export default defineEventHandler(event => {
  requireAdmin(event)
  const query = getQuery(event)
  const q = String(query.q ?? '').trim()
  const where = `u.kind = 'user' AND ${NOT_BOT}${q ? ` AND (u.name || ' ' || u.full_name || ' ' || u.email) LIKE ? ESCAPE '\\'` : ''}`
  const params = q ? [`%${q.replace(/[%_\\]/g, '\\$&')}%`] : []
  const { count } = one<{ count: number }>(`SELECT count(*) AS count FROM users u WHERE ${where}`, ...params)!
  const page = Math.max(1, Math.trunc(Number(query.page)) || 1)
  const users = all<{ id: number, name: string, email: string, isAdmin: number, twoFactor: number, disabled: number, createdAt: string, repos: number }>(
    `SELECT u.id, u.name, u.email, u.is_admin AS isAdmin, u.totp_enabled_at IS NOT NULL AS twoFactor, u.disabled_at IS NOT NULL AS disabled, u.created_at AS createdAt,
       (SELECT count(*) FROM repos r WHERE r.owner_id = u.id) AS repos
     FROM users u WHERE ${where} ORDER BY u.name LIMIT ? OFFSET ?`,
    ...params,
    PER_PAGE,
    (page - 1) * PER_PAGE,
  ).map(u => ({ ...u, isAdmin: !!u.isAdmin, twoFactor: !!u.twoFactor, disabled: !!u.disabled }))
  return { count, pages: Math.ceil(count / PER_PAGE), users }
})
