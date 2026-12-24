defineRouteMeta({
  openAPI: {
    tags: [
      'Issues',
    ],
    summary: 'Find issues across the repositories you can write to',
    parameters: [
      {
        in: 'query',
        name: 'q',
        description: 'Words in the title, or #number',
        schema: {
          type: 'string',
        },
      },
    ],
  },
})

/**
 * Issues the user can track time on (repos they can write to), by title words or #number: for the "Add time" picker.
 * Open ones first.
 */
export default defineEventHandler(event => {
  const user = requireUser(event)
  const q = String(getQuery(event).q ?? '').trim()
  const number = /^#?(\d+)$/.exec(q)?.[1]
  const writable = writableRepos(user)
  const [titled, words] = holdsWords('i.title', q)
  return all<{ owner: string, repo: string, number: number, title: string, closed: number }>(
    `SELECT o.name AS owner, r.name AS repo, i.number, i.title, i.closed_at IS NOT NULL AS closed
     FROM issues i JOIN repos r ON r.id = i.repo_id JOIN users o ON o.id = r.owner_id
     WHERE ${writable.where} AND ((${titled}) OR i.number = ?)
     ORDER BY i.closed_at IS NOT NULL, i.updated_at DESC LIMIT 20`,
    ...writable.params,
    ...words,
    number ? Number(number) : -1,
  )
})
