/** Pull requests, newest first: ?state=open (default), closed (merged ones too) or merged. */
export default defineEventHandler(async event => {
  const { repo } = await openRepo(event)
  const state = String(getQuery(event).state ?? 'open')
  const where = [ONLY_PULLS, state === 'merged' ? 'p.merged_at IS NOT NULL' : state === 'closed' ? 'i.closed_at IS NOT NULL' : 'i.closed_at IS NULL']
  const counts = one<{ open: number, closed: number }>(
    `SELECT count(*) FILTER (WHERE i.closed_at IS NULL) AS open, count(*) FILTER (WHERE i.closed_at IS NOT NULL) AS closed
     FROM issues i JOIN pull_requests p ON p.issue_id = i.id WHERE i.repo_id = ?`,
    repo.id,
  )!
  return { counts, pulls: queryIssues(repo.id, where) }
})
