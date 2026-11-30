/**
 * The repo's kanban board (repoBoard), and whether the viewer may move things on it. ?q= words, ?mine=1 filter it;
 * ?column=<id>&offset= is one column's next page.
 */
export default defineEventHandler(async event => {
  const { repo, access } = await openRepo(event)
  const query = getQuery(event)
  const canWrite = hasAccess(access, 'write')
  const filter = boardFilter(query, event.context.user?.id)
  if (query.column) {
    const board = repoBoard(repo, canWrite, filter, { only: Number(query.column), offset: Math.max(0, Math.trunc(Number(query.offset)) || 0) })
    return { total: board.columns[0]?.total ?? 0, issues: board.issues }
  }
  return { ...repoBoard(repo, canWrite, filter), canWrite }
})
