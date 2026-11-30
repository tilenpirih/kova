defineRouteMeta({
  openAPI: {
    tags: [
      'Repositories',
    ],
    summary: 'List repositories you can see',
    parameters: [
      {
        in: 'query',
        name: 'owner',
        description: 'Only this user\'s or organization\'s',
        schema: {
          type: 'string',
        },
      },
    ],
  },
})

/** The repos the user can see, last pushed first; `?owner=` only one user's or organization's. */
export default defineEventHandler(event => {
  const visible = visibleRepos(event.context.user)
  const owner = getQuery(event).owner
  const rows = all<RepoRow>(
    `SELECT ${REPO_COLUMNS} FROM repos r JOIN users o ON o.id = r.owner_id
     WHERE ${visible.where} ${owner ? 'AND o.name = ?' : ''}
     ORDER BY coalesce(r.pushed_at, r.created_at) DESC LIMIT 200`,
    ...visible.params,
    ...(owner ? [String(owner)] : []),
  )
  // ponytail: the newest 200; paging when someone has more.
  return rows.map(toSummary)
})
