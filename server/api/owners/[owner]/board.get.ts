/**
 * An organization's board: the boards of its repos (its subgroups' too) you can see, lined up by column name (each
 * repo's "In progress" is one column), each repo's last column ("done") at the end. Archived repos stay out. Filters
 * and paging as a repo's board (?q, ?mine, ?column=<name>&offset), and ?repos=a,platform/b for only those (their
 * paths in it).
 */
export default defineEventHandler(event => {
  const user = event.context.user
  const query = getQuery(event)
  const org = openOwner(event)
  if (org.kind !== 'org')
    throw createError({ statusCode: 404, statusMessage: 'No such organization' })
  const boards = all<RepoRow>(
    `SELECT ${REPO_COLUMNS} FROM repos r JOIN users o ON o.id = r.owner_id
     WHERE r.owner_id IN (SELECT org_id FROM org_tree WHERE ancestor_id = ?) AND r.archived_at IS NULL ORDER BY o.name, r.name`,
    org.id,
  )
    .map(repo => ({ repo, access: accessTo(repo, user) }))
    .filter(r => r.access)
    .map(({ repo, access }) => ({ repo, path: repo.owner === org.name ? repo.name : `${repo.owner.slice(org.name.length + 1)}/${repo.name}`, canWrite: hasAccess(access, 'write'), columns: boardColumns(repo, hasAccess(access, 'write')) }))
  // Column names in board order; the "done" ones last.
  const middle = new Set<string>()
  const done = new Set<string>()
  for (const b of boards) {
    b.columns.slice(0, -1).forEach(c => middle.add(c.name))
    if (b.columns.length)
      done.add(b.columns.at(-1)!.name)
  }
  const names = [...[...middle].filter(n => !done.has(n)), ...done]
  const only = String(query.repos ?? '').split(',').filter(Boolean)
  const shown = boards.filter(b => !only.length || only.includes(b.path))
  const filter = boardFilter(query, user?.id)
  /** A column's cards across the repos: in each repo's column of that name. */
  function page(name: string, offset: number) {
    const parts = shown.flatMap(b => {
      const c = b.columns.find(c => c.name === name)
      return c ? [inColumn(b.repo.id, b.columns, c.id)] : []
    })
    const { total, issues } = columnPage(parts, done.has(name), filter, offset)
    const columnId = (i: BoardCard) => boards.find(b => b.repo.owner === i.owner && b.repo.name === i.repo)?.columns.find(c => c.name === name)?.id ?? null
    return { total, issues: issues.map(i => ({ ...i, column: name, columnId: columnId(i) })) }
  }
  if (query.column)
    return page(String(query.column), Math.max(0, Math.trunc(Number(query.offset)) || 0))
  const pages = names.map(name => ({ name, ...page(name, 0) }))
  return {
    columns: pages.map(p => ({ name: p.name, done: done.has(p.name), total: p.total })),
    repos: boards.map(b => ({ owner: b.repo.owner, name: b.repo.name, path: b.path, canWrite: b.canWrite, columns: b.columns.map(c => ({ id: c.id, name: c.name })) })),
    issues: pages.flatMap(p => p.issues),
  }
})
