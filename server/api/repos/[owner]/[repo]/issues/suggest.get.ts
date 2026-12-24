defineRouteMeta({
  openAPI: {
    tags: ['Issues'],
    summary: 'Issues and pull requests to refer to as #12: by the start of the number or a part of the title, open ones first',
    parameters: [
      { in: 'path', name: 'owner', required: true, schema: { type: 'string' } },
      { in: 'path', name: 'repo', required: true, schema: { type: 'string' } },
      { in: 'query', name: 'q', schema: { type: 'string' } },
    ],
  },
})

export default defineEventHandler(async event => {
  const { repo } = await openRepo(event)
  const q = String(getQuery(event).q ?? '').trim()
  const [titled, words] = holdsWords('i.title', q)
  const [numbered, digits] = holds('i.number', q, '')
  const see = seeConfidential(event.context.user)
  return all<{ number: number, title: string, closed: number, pull: number }>(
    `SELECT i.number, i.title, i.closed_at IS NOT NULL AS closed, p.issue_id IS NOT NULL AS pull
     FROM issues i LEFT JOIN pull_requests p ON p.issue_id = i.id
     WHERE i.repo_id = ? AND ${see.where} AND ((${titled}) OR ${numbered})
     ORDER BY i.number = ? DESC, i.closed_at IS NOT NULL, i.updated_at DESC LIMIT 8`,
    repo.id,
    ...see.params,
    ...words,
    ...digits,
    Number(q) || 0,
  )
})
