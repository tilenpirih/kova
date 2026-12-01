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
      {
        in: 'query',
        name: 'writable',
        description: 'Only those you can push to',
        schema: {
          type: 'boolean',
        },
      },
      {
        in: 'query',
        name: 'subgroups',
        description: 'With owner: its subgroups\' too',
        schema: {
          type: 'boolean',
        },
      },
    ],
  },
})

/**
 * The repos the user can see, last pushed first; `?owner=` only one user's or organization's (`&subgroups` and those
 * of the subgroups below it).
 */
export default defineEventHandler(event => {
  const visible = visibleRepos(event.context.user)
  const query = getQuery(event)
  const owner = query.owner ? String(query.owner) : undefined
  const nested = query.subgroups !== undefined && query.subgroups !== 'false'
  const user = event.context.user
  // ?writable: those they can push to (where an issue may move, say).
  const writable = query.writable !== undefined && user ? writableRepos(user) : { where: '1', params: [] }
  const rows = all<RepoRow>(
    `SELECT ${REPO_COLUMNS} FROM repos r JOIN users o ON o.id = r.owner_id
     WHERE ${visible.where} AND ${writable.where} ${owner ? `AND ${nested ? OWNED_BY : 'o.name = ?'}` : ''}
     ORDER BY coalesce(r.pushed_at, r.created_at) DESC LIMIT 200`,
    ...visible.params,
    ...writable.params,
    ...(owner ? nested ? [owner, owner] : [owner] : []),
  )
  // ponytail: the newest 200; paging when someone has more.
  return rows.map(toSummary)
})
