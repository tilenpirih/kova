import type { SQLInputValue } from 'node:sqlite'

/**
 * Issues, newest first, a page (?page=) at a time: ?state=open|closed|all, ?label=<id>, ?assignee=<name>, ?milestone=<id>,
 * ?q=<words in the title>.
 */
export default defineEventHandler(async event => {
  const { repo } = await openRepo(event)
  const query = getQuery(event)
  const where: string[] = [ONLY_ISSUES]
  const params: SQLInputValue[] = []
  if (query.state !== 'all')
    where.push(query.state === 'closed' ? 'i.closed_at IS NOT NULL' : 'i.closed_at IS NULL')
  if (query.label) {
    where.push('i.id IN (SELECT issue_id FROM issue_labels WHERE label_id = ?)')
    params.push(Number(query.label))
  }
  if (query.assignee) {
    where.push('i.id IN (SELECT ia.issue_id FROM issue_assignees ia JOIN users u ON u.id = ia.user_id WHERE u.name = ?)')
    params.push(String(query.assignee))
  }
  if (query.milestone) {
    where.push('i.milestone_id = ?')
    params.push(Number(query.milestone))
  }
  if (query.q) {
    where.push(`i.title LIKE ? ESCAPE '\\'`)
    params.push(`%${String(query.q).replace(/[%_\\]/g, '\\$&')}%`)
  }
  const counts = one<{ open: number, closed: number }>(
    `SELECT count(*) FILTER (WHERE closed_at IS NULL) AS open, count(*) FILTER (WHERE closed_at IS NOT NULL) AS closed FROM issues
     WHERE repo_id = ? AND id NOT IN (SELECT issue_id FROM pull_requests)`,
    repo.id,
  )!
  const pages = Math.ceil(countIssues(repo.id, where, params) / PAGE_SIZE)
  return { counts, pages, issues: queryIssues(repo.id, where, params, PAGE_SIZE, { offset: pageOffset(query.page) }) }
})
