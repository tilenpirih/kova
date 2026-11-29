/**
 * An organization's board: the boards of its repos you can see, lined up by column name (each repo's "In progress"
 * is one column), each repo's last column ("done") at the end. Archived repos stay out.
 */
export default defineEventHandler(event => {
  const user = event.context.user
  const org = one<{ id: number }>(`SELECT id FROM users WHERE name = ? AND kind = 'org'`, getRouterParam(event, 'owner') ?? '')
  if (!org)
    throw createError({ statusCode: 404, statusMessage: 'No such organization' })
  const repos = all<RepoRow>(`SELECT ${REPO_COLUMNS} FROM repos r JOIN users o ON o.id = r.owner_id WHERE r.owner_id = ? AND r.archived_at IS NULL ORDER BY r.name`, org.id)
    .map(repo => ({ repo, access: accessTo(repo, user) }))
    .filter(r => r.access)
  const boards = repos.map(({ repo, access }) => ({ repo, canWrite: hasAccess(access, 'write'), ...repoBoard(repo, hasAccess(access, 'write')) }))
  // Column names in board order; the "done" ones last.
  const middle = new Set<string>()
  const done = new Set<string>()
  for (const b of boards) {
    b.columns.slice(0, -1).forEach(c => middle.add(c.name))
    if (b.columns.length)
      done.add(b.columns.at(-1)!.name)
  }
  const names = [...[...middle].filter(n => !done.has(n)), ...done]
  return {
    columns: names.map(name => ({ name, done: done.has(name) })),
    repos: boards.map(b => ({ owner: b.repo.owner, name: b.repo.name, canWrite: b.canWrite, columns: b.columns.map(c => ({ id: c.id, name: c.name })) })),
    issues: boards.flatMap(b => b.issues.map(i => ({ ...i, column: b.columns.find(c => c.id === i.columnId)?.name ?? null })))
      .sort((a, b) => a.position - b.position),
  }
})
