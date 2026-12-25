import type { SQLInputValue } from 'node:sqlite'
import type { BoardColumn, IssueSummary } from '#shared/types/issues'
import type { SessionUser } from '#shared/types/site'
import type { RepoRow } from './repo'

// In the language of whoever opens the board first.
const defaultColumns = () => [t('Backlog'), t('To do'), t('In progress'), t('Review'), t('Done')]

/** A column shows this many cards at first; scrolling to its end loads as many more. */
export const BOARD_PAGE = 50

type Sql = [string, SQLInputValue[]]
export type BoardCard = Omit<IssueSummary, 'id'>

/** The default columns for boards that have none: asked again with the other workers held off, or two made them twice. */
function newBoards(repoIds: number[]) {
  transaction(() => repoIds.filter(id => !one('SELECT 1 FROM board_columns WHERE repo_id = ?', id)).forEach(id =>
    defaultColumns().forEach((name, i) => run('INSERT INTO board_columns (repo_id, name, position) VALUES (?, ?, ?)', id, name, i))))
}

/** A repo's board columns, left to right; a new board gets a default set, made by the first person who may change it. */
export function boardColumns(repo: RepoRow, canWrite: boolean) {
  const read = () => all<BoardColumn>('SELECT id, name, position FROM board_columns WHERE repo_id = ? ORDER BY position', repo.id)
  const columns = read()
  if (columns.length || !canWrite)
    return columns
  newBoards([repo.id])
  return read()
}

/** Many repos' columns by repo id, in as few queries: an organization's board has every repo's (boardColumns). */
export function boardColumnsOf(repos: { id: number, canWrite: boolean }[]) {
  const read = () => Map.groupBy(all<BoardColumn & { repoId: number }>(
    'SELECT id, name, position, repo_id AS repoId FROM board_columns WHERE repo_id IN (SELECT value FROM json_each(?)) ORDER BY repo_id, position',
    JSON.stringify(repos.map(r => r.id)),
  ), c => c.repoId)
  const columns = read()
  const missing = repos.filter(r => r.canWrite && !columns.has(r.id))
  if (!missing.length)
    return columns
  newBoards(missing.map(r => r.id))
  return read()
}

/**
 * Which issues are in the columns called `name` of these boards (SQL on `i`): closed ones in a board's last ("done");
 * open ones in theirs, or in the first when they have none, or "done" (reopened), or a deleted one. The ids go in as
 * JSON lists: one condition however many repos.
 */
export function inColumns(boards: { repoId: number, columns: BoardColumn[] }[], is: (column: BoardColumn) => boolean): Sql {
  const done = boards.filter(b => b.columns.length && is(b.columns.at(-1)!)).map(b => b.repoId)
  const first = boards.filter(b => b.columns.length > 1 && is(b.columns[0]!))
  const own = boards.flatMap(b => b.columns.slice(1, -1).filter(is).map(c => c.id))
  const middle = first.flatMap(b => b.columns.slice(1, -1).map(c => c.id))
  // Only the parts that apply, each by its repos and closed_at (issues_list): SQLite reads every issue for an OR it
  // can't split, and sorts them all when even one repo comes as a list.
  const among = (column: string, ids: number[]): Sql => ids.length === 1 ? [`${column} = ?`, ids] : [`${column} IN (SELECT value FROM json_each(?))`, [JSON.stringify(ids)]]
  const every = (...parts: Sql[]): Sql => [`(${parts.map(p => p[0]).join(' AND ')})`, parts.flatMap(p => p[1])]
  const open: Sql = ['i.closed_at IS NULL', []]
  const parts: Sql[] = []
  if (done.length)
    parts.push(every(among('i.repo_id', done), ['i.closed_at IS NOT NULL', []]))
  if (own.length)
    parts.push(every(among('i.repo_id', boards.map(b => b.repoId)), open, among('i.column_id', own)))
  if (first.length) {
    const [inMiddle, ids] = among('i.column_id', middle)
    parts.push(every(among('i.repo_id', first.map(b => b.repoId)), open, [`(i.column_id IS NULL OR NOT ${inMiddle})`, ids]))
  }
  return [`(${parts.map(p => p[0]).join(' OR ') || '0'})`, parts.flatMap(p => p[1])]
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
    words: String(query.q ?? '').split(/\s+/).filter(Boolean).slice(0, 10),
    userId: query.mine === '1' && user ? user.id : undefined,
    see: seeConfidential(user),
  }
}

function filterSql(f: BoardFilter): Sql {
  const where: string[] = [f.see.where]
  const params: SQLInputValue[] = [...f.see.params]
  for (const w of f.words) {
    const [card, inCard] = holds(`i.title || ' #' || i.number || ' ' || r.name`, w)
    const [label, inLabel] = holds('l.name', w)
    const [person, inPerson] = holds('u.name', w)
    where.push(`(${card}
      OR EXISTS (SELECT 1 FROM issue_labels il JOIN labels l ON l.id = il.label_id WHERE il.issue_id = i.id AND ${label})
      OR EXISTS (SELECT 1 FROM issue_assignees ia JOIN users u ON u.id = ia.user_id WHERE ia.issue_id = i.id AND ${person}))`)
    params.push(...inCard, ...inLabel, ...inPerson)
  }
  if (f.userId) {
    where.push('EXISTS (SELECT 1 FROM issue_assignees ia WHERE ia.issue_id = i.id AND ia.user_id = ?)')
    params.push(f.userId)
  }
  return [where.join(' AND ') || '1', params]
}

/**
 * One page of a column's cards and how many there are in all; `column`: which issues are in it (inColumns). Cards are
 * in board order; "done" has the last closed first.
 */
export function columnPage(column: Sql, done: boolean, filter: BoardFilter, offset = 0) {
  const [fw, fp] = filterSql(filter)
  const where = [ONLY_ISSUES, column[0], fw]
  const params = [...column[1], ...fp]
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
    const page = columnPage(inColumns([{ repoId: repo.id, columns }], other => other.id === c.id), c.id === done, filter, offset)
    return { column: { ...c, total: page.total }, issues: page.issues.map(i => ({ ...i, columnId: c.id })) }
  })
  return { columns: pages.map(p => p.column), issues: pages.flatMap(p => p.issues) }
}
