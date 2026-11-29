/**
 * Issues the user can track time on (repos they can write to), by title words or #number: for the "Add time" picker.
 * Open ones first.
 */
export default defineEventHandler(event => {
  const user = requireUser(event)
  const q = String(getQuery(event).q ?? '').trim()
  const number = /^#?(\d+)$/.exec(q)?.[1]
  const writable = user.isAdmin
    ? '1'
    : `(r.owner_id = ? OR r.owner_id IN (SELECT org_id FROM org_members WHERE user_id = ?)
        OR r.id IN (SELECT repo_id FROM collaborators WHERE user_id = ? AND role IN ('write', 'admin')))`
  return all<{ owner: string, repo: string, number: number, title: string, closed: number }>(
    `SELECT o.name AS owner, r.name AS repo, i.number, i.title, i.closed_at IS NOT NULL AS closed
     FROM issues i JOIN repos r ON r.id = i.repo_id JOIN users o ON o.id = r.owner_id
     WHERE ${writable} AND (i.title LIKE ? ESCAPE '\\' OR i.number = ?)
     ORDER BY i.closed_at IS NOT NULL, i.updated_at DESC LIMIT 20`,
    ...(user.isAdmin ? [] : [user.id, user.id, user.id]),
    `%${q.replace(/[%_\\]/g, '\\$&')}%`,
    number ? Number(number) : -1,
  )
})
