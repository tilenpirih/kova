import type { SQLInputValue } from 'node:sqlite'
import type { BoardColumn, IssueSummary } from '#shared/types/issues'
import type { SessionUser } from '#shared/types/site'
import type { RepoRow } from './repo'

// In the language of whoever opens the board first.
const defaultColumns = () => [$t('Backlog'), $t('To do'), $t('In progress'), $t('Review'), $t('Done')]

/** A column shows this many cards at first; scrolling to its end loads as many more. */
export const BOARD_PAGE = 50

type Sql = [string, SQLInputValue[]]
export type BoardCard = Omit<IssueSummary, 'id'>

/** A repo's board columns, left to right; a new board gets a default set, made by the first person who may change it. */
export function boardColumns(repo: RepoRow, canWrite: boolean) {
  let columns = all<BoardColumn>('SELECT id, name, position FROM board_columns WHERE repo_id = ? ORDER BY position', repo.id)
  if (!columns.length && canWrite) {
    transaction(() => defaultColumns().forEach((name, i) => run('INSERT INTO board_columns (repo_id, name, position) VALUES (?, ?, ?)', repo.id, name, i)))
    columns = all<BoardColumn>('SELECT id, name, position FROM board_columns WHERE repo_id = ? ORDER BY position', repo.id)
  }
  return columns
}

/**
 * Which of a repo's issues are in one of its columns (SQL on `i`): closed ones in the last ("done"); open ones in
 * theirs, or in the first when they have none, or "done" (reopened), or a deleted one.
 */
export function inColumn(repoId: number, columns: BoardColumn[], id: number): Sql {
  const middle = columns.slice(1, -1).map(c => c.id)
  if (id === columns.at(-1)?.id)
    return ['(i.repo_id = ? AND i.closed_at IS NOT NULL)', [repoId]]
  if (id === columns[0]?.id)
    return [`(i.repo_id = ? AND i.closed_at IS NULL AND (i.column_id IS NULL OR i.column_id NOT IN (${middle.map(() => '?').join(',')})))`, [repoId, ...middle]]
  return ['(i.repo_id = ? AND i.closed_at IS NULL AND i.column_id = ?)', [repoId, id]]
}

/** The board's filter: every word must be in the title, #number, repo, a label or a person; `userId`: on them. */
export interface BoardFilter {
  words: string[]
  userId?: number
  /** Confidential issues they may see (seeConfidential). */
  see: { where: string, params: SQLInputValue[] }
}

export function boardFilter(query: Record<string, unknown>, user?: SessionUser): BoardFilter {
  return {
    words: String(query.q ?? '').toLowerCase().split(/\s+/).filter(Boolean).slice(0, 10),
    userId: query.mine === '1' && user ? user.id : undefined,
    see: seeConfidential(user),
  }
}

function filterSql(f: BoardFilter): Sql {
  const where: string[] = [f.see.where]
  const params: SQLInputValue[] = [...f.see.params]
  // ponytail: SQLite's lower() folds ASCII only; "Č" doesn't find "č". The ICU extension if that matters.
  for (const w of f.words) {
    where.push(`(instr(lower(i.title), ?) OR instr('#' || i.number, ?) OR instr(lower(r.name), ?)
      OR EXISTS (SELECT 1 FROM issue_labels il JOIN labels l ON l.id = il.label_id WHERE il.issue_id = i.id AND instr(lower(l.name), ?))
      OR EXISTS (SELECT 1 FROM issue_assignees ia JOIN users u ON u.id = ia.user_id WHERE ia.issue_id = i.id AND instr(lower(u.name), ?)))`)
    params.push(w, w, w, w, w)
  }
  if (f.userId) {
    where.push('EXISTS (SELECT 1 FROM issue_assignees ia WHERE ia.issue_id = i.id AND ia.user_id = ?)')
    params.push(f.userId)
  }
  return [where.join(' AND ') || '1', params]
}

/**
 * One page of a column's cards and how many there are in all. `parts`: which issues are in it (inColumn, one per repo
 * on an organization's board). Columns are in board order; "done" has the last closed first.
 */
export function columnPage(parts: Sql[], done: boolean, filter: BoardFilter, offset = 0) {
  if (!parts.length)
    return { total: 0, issues: [] as BoardCard[] }
  const [fw, fp] = filterSql(filter)
  const where = [ONLY_ISSUES, `(${parts.map(p => p[0]).join(' OR ')})`, fw]
  const params = [...parts.flatMap(p => p[1]), ...fp]
  return {
    total: countIssues(null, where, params),
    issues: queryIssues(null, where, params, BOARD_PAGE, { offset, order: done ? 'i.closed_at DESC, i.id DESC' : 'i.position, i.number DESC' })
      .map(({ id, ...i }): BoardCard => i),
  }
}

/**
 * A repo's kanban board: its columns with how many cards each has, and the first page of each (columnId: the column
 * they show in). `only`: just that column's cards, from `offset`.
 */
export function repoBoard(repo: RepoRow, canWrite: boolean, filter: BoardFilter, { only, offset = 0 }: { only?: number, offset?: number } = {}) {
  const columns = boardColumns(repo, canWrite)
  const done = columns.at(-1)?.id
  const pages = columns.filter(c => only === undefined || c.id === only).map(c => {
    const page = columnPage([inColumn(repo.id, columns, c.id)], c.id === done, filter, offset)
    return { column: { ...c, total: page.total }, issues: page.issues.map(i => ({ ...i, columnId: c.id })) }
  })
  return { columns: pages.map(p => p.column), issues: pages.flatMap(p => p.issues) }
}
