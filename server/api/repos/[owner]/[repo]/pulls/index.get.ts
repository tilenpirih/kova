/** Pull requests, newest first, a page (?page=) at a time: ?state=open (default), closed (merged ones too) or merged. */
export default defineEventHandler(async event => {
  const { repo } = await openRepo(event)
  const query = getQuery(event)
  const state = String(query.state ?? 'open')
  const where = [ONLY_PULLS, state === 'merged' ? 'p.merged_at IS NOT NULL' : state === 'closed' ? 'i.closed_at IS NOT NULL' : 'i.closed_at IS NULL']
  const counts = one<{ open: number, closed: number }>(
    `SELECT count(*) FILTER (WHERE i.closed_at IS NULL) AS open, count(*) FILTER (WHERE i.closed_at IS NOT NULL) AS closed
     FROM issues i JOIN pull_requests p ON p.issue_id = i.id WHERE i.repo_id = ?`,
    repo.id,
  )!
  return { counts, pages: Math.ceil(countIssues(repo.id, where) / PAGE_SIZE), pulls: queryIssues(repo.id, where, [], PAGE_SIZE, { offset: pageOffset(query.page) }) }
})
