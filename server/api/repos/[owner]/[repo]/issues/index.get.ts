import type { SQLInputValue } from 'node:sqlite'

defineRouteMeta({
  openAPI: {
    tags: [
      'Issues',
    ],
    summary: 'List issues (not pull requests), 50 a page',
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
            'all',
          ],
        },
      },
      {
        in: 'query',
        name: 'label',
        description: 'A label\'s id',
        schema: {
          type: 'integer',
        },
      },
      {
        in: 'query',
        name: 'labels',
        description: 'Label names, comma-separated: issues that have every one',
        schema: {
          type: 'string',
        },
      },
      {
        in: 'query',
        name: 'assignee',
        description: 'A username',
        schema: {
          type: 'string',
        },
      },
      {
        in: 'query',
        name: 'milestone',
        description: 'A milestone\'s id',
        schema: {
          type: 'integer',
        },
      },
      {
        in: 'query',
        name: 'q',
        description: 'Words in the title',
        schema: {
          type: 'string',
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

/**
 * Issues, newest first, a page (?page=) at a time: ?state=open|closed|all, ?label=<id>, ?labels=<name,name>,
 * ?assignee=<name>, ?milestone=<id>, ?q=<words in the title>.
 */
export default defineEventHandler(async event => {
  const { repo } = await openRepo(event)
  const query = getQuery(event)
  const see = seeConfidential(event.context.user)
  const where: string[] = [ONLY_ISSUES, see.where]
  const params: SQLInputValue[] = [...see.params]
  if (query.state !== 'all')
    where.push(query.state === 'closed' ? 'i.closed_at IS NOT NULL' : 'i.closed_at IS NULL')
  if (query.label) {
    where.push('i.id IN (SELECT issue_id FROM issue_labels WHERE label_id = ?)')
    params.push(Number(query.label))
  }
  // By name, as GitHub's API (and the issue list's URL, which reads better than an id).
  for (const label of String(query.labels ?? '').split(',').map(l => l.trim()).filter(Boolean)) {
    where.push('i.id IN (SELECT il.issue_id FROM issue_labels il JOIN labels l ON l.id = il.label_id WHERE l.name = ?)')
    params.push(label)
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
    `SELECT count(*) FILTER (WHERE closed_at IS NULL) AS open, count(*) FILTER (WHERE closed_at IS NOT NULL) AS closed FROM issues i
     WHERE repo_id = ? AND id NOT IN (SELECT issue_id FROM pull_requests) AND ${see.where}`,
    repo.id,
    ...see.params,
  )!
  const pages = Math.ceil(countIssues(repo.id, where, params) / PAGE_SIZE)
  return { counts, pages, issues: queryIssues(repo.id, where, params, PAGE_SIZE, { offset: pageOffset(query.page) }) }
})
