import type { SQLInputValue } from 'node:sqlite'

defineRouteMeta({
  openAPI: {
    tags: [
      'Issues',
    ],
    summary: 'Your issues or pull requests: on you, opened by you, or waiting for your review',
  },
})

/**
 * Your issues across the repos you can see, a page (?page=) at a time: ?filter=assigned (to you, the default), created
 * (by you) or review (pull requests that wait for your review), ?type=pulls for pull requests, ?state=open|closed.
 */
const MINE: Record<string, string> = {
  assigned: 'i.id IN (SELECT issue_id FROM issue_assignees WHERE user_id = ?)',
  created: 'i.author_id = ?',
  review: 'i.id IN (SELECT issue_id FROM review_requests WHERE user_id = ?)',
}

export default defineEventHandler(event => {
  const user = requireUser(event)
  const query = getQuery(event)
  const visible = visibleRepos(user)
  const see = seeConfidential(user)
  const filter = String(query.filter ?? 'assigned')
  const where = [visible.where, see.where, query.type === 'pulls' || filter === 'review' ? ONLY_PULLS : ONLY_ISSUES, named(MINE, filter, 'assigned')]
  const params: SQLInputValue[] = [...visible.params, ...see.params, user.id]
  const counts = { open: countIssues(null, [...where, 'i.closed_at IS NULL'], params), closed: countIssues(null, [...where, 'i.closed_at IS NOT NULL'], params) }
  const closed = query.state === 'closed'
  const shown = [...where, closed ? 'i.closed_at IS NOT NULL' : 'i.closed_at IS NULL']
  return { counts, pages: Math.ceil((closed ? counts.closed : counts.open) / PAGE_SIZE), issues: queryIssues(null, shown, params, PAGE_SIZE, { offset: pageOffset(query.page) }) }
})
