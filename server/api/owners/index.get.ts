/**
 * Organizations (`?kind=org`, the default) or users (`?kind=user`), for Explore: with how many members, and how many
 * of their repositories the user can see. `?q=` filters by name.
 */
export default defineEventHandler(event => {
  const query = getQuery(event)
  const kind = query.kind === 'user' ? 'user' : 'org'
  const visible = visibleRepos(event.context.user)
  const q = String(query.q ?? '').replace(/[%_\\]/g, '\\$&')
  return all<{ name: string, fullName: string, description: string, members: number, repos: number, mine: number }>(
    `SELECT u.name, u.full_name AS fullName, u.description,
       (SELECT count(*) FROM org_members m WHERE m.org_id = u.id) AS members,
       (SELECT count(*) FROM repos r WHERE r.owner_id = u.id AND ${visible.where}) AS repos,
       EXISTS (SELECT 1 FROM org_members m WHERE m.org_id = u.id AND m.user_id = ?) AS mine
     FROM users u WHERE u.kind = ? AND (u.name LIKE ? ESCAPE '\\' OR u.full_name LIKE ? ESCAPE '\\')
     ORDER BY mine DESC, u.name LIMIT 200`,
    ...visible.params,
    event.context.user?.id ?? 0,
    kind,
    `%${q}%`,
    `%${q}%`,
  ).map(o => ({ ...o, mine: !!o.mine }))
})
