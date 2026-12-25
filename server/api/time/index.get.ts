import type { SQLInputValue } from 'node:sqlite'

/**
 * Tracked time across the repos where the user has write access (the teams they're on), for reports:
 * ?owner=<user or org> (an organization's subgroups too), ?repo=<owner/name>, ?user=<name>, ?from and ?to (UTC
 * instants, from inclusive, to exclusive). The newest 2,000 of them, and ?page=2 the next: a page that isn't full is
 * the last one.
 * Without write access anywhere, a user sees only their own time.
 */
export default defineEventHandler(event => {
  const user = requireUser(event)
  const query = getQuery(event)
  const where: string[] = ['t.seconds IS NOT NULL']
  const params: SQLInputValue[] = []
  if (!user.isAdmin) {
    // Repos the user can write to, and their own time anywhere.
    const writable = writableRepos(user)
    where.push(`(t.user_id = ? OR ${writable.where})`)
    params.push(user.id, ...writable.params)
  }
  if (query.owner) {
    where.push(OWNED_BY)
    params.push(String(query.owner), String(query.owner))
  }
  if (query.repo) {
    // The owner may be a subgroup: acme/platform/api.
    const repo = String(query.repo)
    where.push('o.name = ? AND r.name = ?')
    params.push(repo.slice(0, Math.max(0, repo.lastIndexOf('/'))), repo.slice(repo.lastIndexOf('/') + 1))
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
  return queryTime(where, params, query.page)
})
