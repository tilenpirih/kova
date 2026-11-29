import type { BoardColumn } from '#shared/types/issues'

const DEFAULT_COLUMNS = ['Backlog', 'To do', 'In progress', 'Review', 'Done']

/**
 * The kanban board: its columns (a new board gets a default set) and the issues on it: every open one (those in no
 * column show in the first), and those closed in the last 14 days, in the last column ("done").
 */
export default defineEventHandler(async event => {
  const { repo, access } = await openRepo(event)
  let columns = all<BoardColumn>('SELECT id, name, position FROM board_columns WHERE repo_id = ? ORDER BY position', repo.id)
  if (!columns.length && hasAccess(access, 'write')) {
    transaction(() => DEFAULT_COLUMNS.forEach((name, i) => run('INSERT INTO board_columns (repo_id, name, position) VALUES (?, ?, ?)', repo.id, name, i)))
    columns = all<BoardColumn>('SELECT id, name, position FROM board_columns WHERE repo_id = ? ORDER BY position', repo.id)
  }
  const since = new Date(Date.now() - 14 * 86_400_000).toISOString()
  const issues = queryIssues(repo.id, [ONLY_ISSUES, '(i.closed_at IS NULL OR i.closed_at > ?)'], [since], 1000)
  const first = columns[0]?.id ?? null
  const done = columns.at(-1)?.id ?? null
  return {
    columns,
    canWrite: hasAccess(access, 'write'),
    issues: issues
      // Closed is done; open but in "done" (reopened) is back at the start.
      .map(({ id, ...i }) => ({ ...i, columnId: i.closedAt ? done : (i.columnId && i.columnId !== done ? i.columnId : first) }))
      .sort((a, b) => a.position - b.position),
  }
})
