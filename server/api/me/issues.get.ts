import type { SQLInputValue } from 'node:sqlite'

defineRouteMeta({
  openAPI: {
    tags: [
      'Issues',
    ],
    summary: 'Your issues: on you, or opened by you',
  },
})

/**
 * Your issues across the repos you can see, a page (?page=) at a time: ?filter=assigned (to you, the default) or created
 * (by you), ?state=open|closed.
 */
export default defineEventHandler(event => {
  const user = requireUser(event)
  const query = getQuery(event)
  const visible = visibleRepos(user)
  const see = seeConfidential(user)
  const where = [visible.where, see.where, 'i.id NOT IN (SELECT issue_id FROM pull_requests)', query.filter === 'created' ? 'i.author_id = ?' : 'i.id IN (SELECT issue_id FROM issue_assignees WHERE user_id = ?)']
  const params: SQLInputValue[] = [...visible.params, ...see.params, user.id]
  const counts = one<{ open: number, closed: number }>(
    `SELECT count(*) FILTER (WHERE i.closed_at IS NULL) AS open, count(*) FILTER (WHERE i.closed_at IS NOT NULL) AS closed
     FROM issues i JOIN repos r ON r.id = i.repo_id WHERE ${where.join(' AND ')}`,
    ...params,
  )!
  const shown = [...where, query.state === 'closed' ? 'i.closed_at IS NOT NULL' : 'i.closed_at IS NULL']
  return { counts, pages: Math.ceil(countIssues(null, shown, params) / PAGE_SIZE), issues: queryIssues(null, shown, params, PAGE_SIZE, { offset: pageOffset(query.page) }) }
})
