import type { SQLInputValue } from 'node:sqlite'

/**
 * Tracked time across the repos where the user has write access (the teams they're on), for reports:
 * ?owner=<user or org>, ?repo=<owner/name>, ?user=<name>, ?from and ?to (UTC instants, from inclusive, to exclusive).
 * Without write access anywhere, a user sees only their own time.
 */
export default defineEventHandler(event => {
  const user = requireUser(event)
  const query = getQuery(event)
  const where: string[] = ['t.seconds IS NOT NULL']
  const params: SQLInputValue[] = []
  if (!user.isAdmin) {
    // Repos the user can write to: their own, their organizations', or as a write/admin collaborator; and their own
    // time anywhere.
    where.push(`(t.user_id = ? OR r.owner_id = ? OR r.owner_id IN (SELECT org_id FROM org_members WHERE user_id = ?)
      OR r.id IN (SELECT repo_id FROM collaborators WHERE user_id = ? AND role IN ('write', 'admin')))`)
    params.push(user.id, user.id, user.id, user.id)
  }
  if (query.owner) {
    where.push('o.name = ?')
    params.push(String(query.owner))
  }
  if (query.repo) {
    const [owner, name] = String(query.repo).split('/')
    where.push('o.name = ? AND r.name = ?')
    params.push(owner ?? '', name ?? '')
  }
  if (query.user) {
    where.push('u.name = ?')
    params.push(String(query.user))
  }
  // Instants in UTC: the page turns the user's local days into them.
  const instant = (value: unknown) => typeof value === 'string' && !Number.isNaN(Date.parse(value)) ? new Date(value).toISOString().replace(/\.\d+Z$/, 'Z') : undefined
  const from = instant(query.from)
  const to = instant(query.to)
  if (from) {
    where.push('t.started_at >= ?')
    params.push(from)
  }
  if (to) {
    where.push('t.started_at < ?')
    params.push(to)
  }
  // ponytail: the newest 2000 entries; a report over more should be paged or summed in SQL.
  return queryTime(where, params)
})
