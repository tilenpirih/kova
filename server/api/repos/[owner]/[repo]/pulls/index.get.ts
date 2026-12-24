defineRouteMeta({
  openAPI: {
    tags: [
      'Pull requests',
    ],
    summary: 'List pull requests, 50 a page',
    parameters: [
      {
        in: 'path',
        name: 'owner',
        required: true,
        schema: {
          type: 'string',
        },
      },
      {
        in: 'path',
        name: 'repo',
        required: true,
        schema: {
          type: 'string',
        },
      },
      {
        in: 'query',
        name: 'state',
        description: '',
        schema: {
          type: 'string',
          enum: [
            'open',
            'closed',
            'merged',
            'all',
          ],
        },
      },
      {
        in: 'query',
        name: 'page',
        description: 'From 1',
        schema: {
          type: 'integer',
        },
      },
    ],
  },
})

/** Pull requests, newest first, a page (?page=) at a time: ?state=open (default), closed (merged ones too), merged or all. */
export default defineEventHandler(async event => {
  const { repo } = await openRepo(event)
  const query = getQuery(event)
  const state = String(query.state ?? 'open')
  const where = [ONLY_PULLS, ...state === 'all' ? [] : [state === 'merged' ? 'p.merged_at IS NOT NULL' : state === 'closed' ? 'i.closed_at IS NOT NULL' : 'i.closed_at IS NULL']]
  const counts = one<{ open: number, closed: number }>(
    `SELECT count(*) FILTER (WHERE i.closed_at IS NULL) AS open, count(*) FILTER (WHERE i.closed_at IS NOT NULL) AS closed
     FROM issues i JOIN pull_requests p ON p.issue_id = i.id WHERE i.repo_id = ?`,
    repo.id,
  )!
  return { counts, pages: Math.ceil(countIssues(repo.id, where) / PAGE_SIZE), pulls: queryIssues(repo.id, where, [], PAGE_SIZE, { offset: pageOffset(query.page) }) }
})
