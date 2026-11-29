import type { RepoSummary } from '#shared/types/git'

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
  return rows.map((r): RepoSummary => ({ owner: r.owner, name: r.name, description: r.description, private: !!r.private, updatedAt: r.pushedAt ?? r.createdAt }))
})
