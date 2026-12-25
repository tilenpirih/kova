import type { H3Event } from 'h3'
import type { SQLInputValue } from 'node:sqlite'
import type { Access } from '#shared/types/git'
import type { IssueSummary, Label, Repeat, TimeEntry } from '#shared/types/issues'
import type { SessionUser } from '#shared/types/site'
import { TIME_PAGE } from '#shared/types/issues'

export interface IssueRow {
  id: number
  repoId: number
  number: number
  title: string
  body: string
  authorId: number | null
  closedAt: string | null
  confidential: number
  lockedAt: string | null
}

/** The issue named by the route's :number in the route's repo, with the user's access; 404 if either isn't there. */
export async function openIssue(event: H3Event, need: Access = 'read') {
  const opened = await openRepo(event, need)
  const issue = one<IssueRow>(
    `SELECT id, repo_id AS repoId, number, title, body, author_id AS authorId, closed_at AS closedAt, confidential, locked_at AS lockedAt FROM issues WHERE repo_id = ? AND number = ?`,
    opened.repo.id,
    Number(getRouterParam(event, 'number')),
  )
  // A confidential one is as if it weren't there, to those who may not see it.
  if (!issue || (issue.confidential && !canSeeConfidential(event.context.user, issue.id)))
    throw createError({ statusCode: 404, message: t('No such issue') })
  return { ...opened, issue }
}

/** Throws where the conversation is locked, unless they can write. */
export function assertUnlocked(issue: Pick<IssueRow, 'lockedAt'>, access: Access) {
  if (issue.lockedAt && !hasAccess(access, 'write'))
    throw createError({ statusCode: 403, message: t('This conversation is locked: only people with write access go on with it') })
}

/** The number a repo's next issue or pull request gets, in the transaction that makes it. */
export function nextNumber(repoId: number) {
  return one<{ n: number }>('SELECT max(coalesce((SELECT max(number) FROM issues WHERE repo_id = r.id), 0), r.last_number) + 1 AS n FROM repos r WHERE r.id = ?', repoId)!.n
}

/**
 * SQL: the issue `i` is one the user may see in a repo they can see: not confidential, or theirs, on them, or in a
 * repo they can write to.
 */
export function seeConfidential(user?: SessionUser): { where: string, params: SQLInputValue[] } {
  if (user?.isAdmin)
    return { where: '1', params: [] }
  if (!user)
    return { where: 'i.confidential = 0', params: [] }
  return {
    where: `(i.confidential = 0 OR i.author_id = ? OR EXISTS (SELECT 1 FROM issue_assignees ca WHERE ca.issue_id = i.id AND ca.user_id = ?)
      OR i.repo_id IN (SELECT repo_id FROM repo_access WHERE user_id = ? AND role != 'read'))`,
    params: [user.id, user.id, user.id],
  }
}

/** SQL for the notifications (`i`, `r`: their issue and repo) someone may still see: they may have lost access since. */
export function visibleNotifications(user: SessionUser) {
  const [repos, issues] = [visibleRepos(user), seeConfidential(user)]
  return { where: `${repos.where} AND (i.id IS NULL OR ${issues.where})`, params: [...repos.params, ...issues.params] }
}

/** SQL for those of the notifications `n` with a reason, or of a repository (owner/name), as the page filters them. */
export function filterNotifications({ reason, repo }: { reason?: unknown, repo?: unknown }) {
  const at = String(repo ?? '').lastIndexOf('/')
  return {
    where: `${reason ? 'n.reason = ?' : '1'} AND ${repo ? 'coalesce((SELECT repo_id FROM issues WHERE id = n.issue_id), n.repo_id) = ?' : '1'}`,
    params: [...(reason ? [String(reason)] : []), ...(repo ? [findRepo(String(repo).slice(0, at), String(repo).slice(at + 1))?.id ?? 0] : [])],
  }
}

export function canSeeConfidential(user: SessionUser | undefined, issueId: number) {
  const see = seeConfidential(user)
  return !!one(`SELECT 1 FROM issues i WHERE i.id = ? AND ${see.where}`, issueId, ...see.params)
}

/**
 * A copy of an issue in a repo (the same one, or another): its title, text, author, confidentiality, people, and the
 * labels and milestone that repo has by the same names. Its id and number.
 */
export function copyIssue(issueId: number, repoId: number) {
  return transaction(() => {
    const number = nextNumber(repoId)
    const id = insert(
      `INSERT INTO issues (repo_id, number, title, body, author_id, confidential, estimate_minutes, due_on, position, milestone_id)
       SELECT ?, ?, i.title, i.body, i.author_id, i.confidential, i.estimate_minutes, i.due_on, ?,
         (SELECT n.id FROM milestones n JOIN milestones m ON m.title = n.title WHERE m.id = i.milestone_id AND n.repo_id = ? AND n.closed_at IS NULL)
       FROM issues i WHERE i.id = ?`,
      repoId,
      number,
      -Date.now() / 1000,
      repoId,
      issueId,
    )
    run(`INSERT INTO issue_labels (issue_id, label_id) SELECT ?, n.id FROM issue_labels il JOIN labels l ON l.id = il.label_id JOIN labels n ON n.name = l.name AND n.repo_id = ? WHERE il.issue_id = ?`, id, repoId, issueId)
    run('INSERT INTO issue_assignees (issue_id, user_id) SELECT ?, user_id FROM issue_assignees WHERE issue_id = ?', id, issueId)
    return { id, number }
  })
}

/** Repeating issues that are due: a copy of each opens, carrying the repeat on to the next time. */
export function openRepeats(at = now()) {
  for (const due of all<{ id: number, repoId: number, repeat: Repeat, repeatFrom: string, authorId: number | null }>(
    // An archived repo is read-only: its next one waits until it's back.
    `SELECT i.id, i.repo_id AS repoId, i.repeat, i.repeat_from AS repeatFrom, i.author_id AS authorId FROM issues i JOIN repos r ON r.id = i.repo_id
     WHERE i.repeat_at <= ? AND r.archived_at IS NULL`,
    at,
  )) {
    const copy = transaction(() => {
      const copy = copyIssue(due.id, due.repoId)
      // Its day, if it had one, was the last one's.
      run('UPDATE issues SET repeat = ?, repeat_from = ?, repeat_at = ?, due_on = NULL WHERE id = ?', due.repeat, due.repeatFrom, nextRepeat(due.repeatFrom, due.repeat, at), copy.id)
      run('UPDATE issues SET repeat = NULL, repeat_at = NULL, repeat_from = NULL WHERE id = ?', due.id)
      return copy
    })
    const repo = repoById(due.repoId)
    if (repo)
      issueEvent(repo, copy.id, 'opened', due.authorId)
  }
}

/**
 * Tells the people on an issue (whoever opened it, if no one is) that it's due the next day: once for each day it's
 * due, from 7:00 UTC, and at once for one that got its date later than that.
 */
export function remindDue(at = Date.now()) {
  const day = (hours: number) => new Date(at + hours * 3_600_000).toISOString().slice(0, 10)
  for (const { id, repoId, dueOn } of all<{ id: number, repoId: number, dueOn: string }>(
    `SELECT i.id, i.repo_id AS repoId, i.due_on AS dueOn FROM issues i JOIN repos r ON r.id = i.repo_id
     WHERE i.due_on BETWEEN ? AND ? AND i.closed_at IS NULL AND i.due_told IS NOT i.due_on AND r.archived_at IS NULL`,
    day(0),
    day(17),
  )) {
    run('UPDATE issues SET due_told = due_on WHERE id = ?', id)
    const repo = repoById(repoId)
    if (repo)
      dueEvent(repo, id, dueOn)
  }
}

/** Throws unless the user may change labels, assignees, state and the board: write access. */
export function requireWrite(access: Access) {
  if (!hasAccess(access, 'write'))
    throw createError({ statusCode: 403, message: t('You need write access to this repository') })
}

const ISSUE_COLUMNS = `i.id, ro.name AS owner, r.name AS repo, i.number, i.title, i.closed_at AS closedAt, i.created_at AS createdAt, i.updated_at AS updatedAt, i.confidential, ${BLOCKED} AS blocked,
  i.position, i.column_id AS columnId, i.estimate_minutes AS estimateMinutes, i.due_on AS dueOn, a.name AS author,
  m.id AS milestoneId, m.title AS milestoneTitle,
  p.head AS pullHead, p.base AS pullBase, p.draft AS pullDraft, p.merged_at AS pullMergedAt, p.head_owner AS pullHeadOwner,
  (SELECT count(*) FROM comments c WHERE c.issue_id = i.id AND c.kind = 'comment' AND c.pending = 0) AS comments,
  (SELECT coalesce(sum(t.seconds), 0) FROM time_entries t WHERE t.issue_id = i.id) AS spentSeconds`
const ISSUE_JOINS = `FROM issues i JOIN repos r ON r.id = i.repo_id JOIN users ro ON ro.id = r.owner_id
  LEFT JOIN users a ON a.id = i.author_id LEFT JOIN milestones m ON m.id = i.milestone_id
  LEFT JOIN pull_requests p ON p.issue_id = i.id`
/** ISSUE_JOINS with only the tables `where` names, for counting: SQLite makes every join of an aggregate, used or not. */
function countJoins(where: string[]) {
  const uses = (alias: string) => new RegExp(`\\b${alias}\\.`).test(where.join(' '))
  return `FROM issues i ${uses('r') || uses('ro') ? 'JOIN repos r ON r.id = i.repo_id JOIN users ro ON ro.id = r.owner_id ' : ''}${uses('a') ? 'LEFT JOIN users a ON a.id = i.author_id ' : ''}${uses('m') ? 'LEFT JOIN milestones m ON m.id = i.milestone_id ' : ''}LEFT JOIN pull_requests p ON p.issue_id = i.id`
}

type IssueListRow = Omit<IssueSummary, 'state' | 'labels' | 'milestone' | 'assignees' | 'tasks' | 'pull' | 'confidential' | 'blocked'> & {
  id: number
  confidential: number
  blocked: number
  milestoneId: number | null
  milestoneTitle: string | null
  pullHead: string | null
  pullBase: string | null
  pullDraft: number | null
  pullMergedAt: string | null
  pullHeadOwner: string | null
}

/**
 * SQL: the user (? five times) hears of the issue `i`: subscribed to it, or, unless they muted it, they opened it, are
 * on it, commented, or watch its repo.
 */
export const FOLLOWS = `coalesce(
  (SELECT s.subscribed FROM issue_subscriptions s WHERE s.issue_id = i.id AND s.user_id = ?),
  i.author_id = ? OR EXISTS (SELECT 1 FROM issue_assignees ia WHERE ia.issue_id = i.id AND ia.user_id = ?)
    OR EXISTS (SELECT 1 FROM comments c WHERE c.issue_id = i.id AND c.author_id = ?)
    OR EXISTS (SELECT 1 FROM watches w WHERE w.repo_id = i.repo_id AND w.user_id = ?)
) = 1`

/** FOLLOWS' parameters: the user, five times. */
export const followsParams = (userId: number) => [userId, userId, userId, userId, userId]

/** In queryIssues' `where`: issues only, or pull requests only. */
export const ONLY_ISSUES = 'p.issue_id IS NULL'
export const ONLY_PULLS = 'p.issue_id IS NOT NULL'

/**
 * Issues matching `where` (SQL on `i`, its repo `r` and pull request `p`) with their labels and assignees: a repo's
 * newest first, or with no repo, across repos (`where` limits them to the visible ones) the last changed first;
 * `order` (SQL) for another order, `offset` for later pages.
 */
export function queryIssues(repoId: number | null, where: string[] = [], params: SQLInputValue[] = [], limit = 200, { order, offset = 0 }: { order?: string, offset?: number } = {}): (IssueSummary & { id: number })[] {
  const rows = all<IssueListRow>(
    `SELECT ${ISSUE_COLUMNS} ${ISSUE_JOINS} WHERE ${[repoId ? 'i.repo_id = ?' : '1', ...where].join(' AND ')}
     ORDER BY ${order ?? `${repoId ? 'i.number' : 'i.updated_at'} DESC`} LIMIT ${Math.trunc(limit)} OFFSET ${Math.trunc(offset)}`,
    ...(repoId ? [repoId] : []),
    ...params,
  )
  const labels = labelsOf(rows.map(r => r.id))
  const assignees = assigneesOf(rows.map(r => r.id))
  const tasks = tasksOf(rows.map(r => r.id))
  return rows.map(({ milestoneId, milestoneTitle, pullHead, pullBase, pullDraft, pullMergedAt, pullHeadOwner, ...r }) => ({
    ...r,
    confidential: !!r.confidential,
    blocked: !!r.blocked,
    state: r.closedAt ? 'closed' : 'open',
    // The owner's name when it was opened: a list needn't follow a fork's renames.
    pull: pullHead ? { head: pullHead, headOwner: pullHeadOwner, headRepo: null, base: pullBase!, draft: !!pullDraft, mergedAt: pullMergedAt } : null,
    labels: labels.get(r.id) ?? [],
    assignees: assignees.get(r.id) ?? [],
    tasks: tasks.get(r.id) ?? null,
    milestone: milestoneId ? { id: milestoneId, title: milestoneTitle! } : null,
  }))
}

/** How many issues match, as queryIssues takes them. */
export function countIssues(repoId: number | null, where: string[] = [], params: SQLInputValue[] = []) {
  return one<{ n: number }>(
    `SELECT count(*) AS n ${countJoins(where)} WHERE ${[repoId ? 'i.repo_id = ?' : '1', ...where].join(' AND ')}`,
    ...(repoId ? [repoId] : []),
    ...params,
  )!.n
}

/** Lists come in pages of this many (?page=, from 1). */
export const PAGE_SIZE = 50

/** The ?page= of a list: its offset. */
export function pageOffset(page: unknown) {
  return (whole(page, 1) - 1) * PAGE_SIZE
}

const ORDERS: Record<string, string> = { newest: 'i.number DESC', oldest: 'i.number', updated: 'i.updated_at DESC', comments: 'comments DESC, i.number DESC', due: 'i.due_on IS NULL, i.due_on, i.number DESC' }

/**
 * A repo's issues, or its pull requests, as its list asks for them (the query of the page's URL): ?state (open, closed,
 * all; merged for pull requests), label (id) or labels (names), assignee and author (names), milestone (id), q (in the
 * title or text, or #12), sort and page. "-" for a label, assignee or milestone: those without one. With how many are
 * open and closed under the same filters.
 */
export function listIssues(repoId: number, user: SessionUser | undefined, query: Record<string, unknown>, kind: typeof ONLY_ISSUES | typeof ONLY_PULLS) {
  const see = seeConfidential(user)
  const where = [kind, see.where]
  const params: SQLInputValue[] = [...see.params]
  const and = (sql: string, ...values: SQLInputValue[]) => {
    where.push(sql)
    params.push(...values)
  }
  if (query.label)
    and('i.id IN (SELECT issue_id FROM issue_labels WHERE label_id = ?)', Number(query.label) || 0)
  // By name, as GitHub's API (and the list's URL, which reads better than an id).
  const labels = String(query.labels ?? '').split(',').map(l => l.trim()).filter(Boolean).slice(0, 20)
  if (labels.includes('-'))
    and('NOT EXISTS (SELECT 1 FROM issue_labels il WHERE il.issue_id = i.id)')
  for (const label of labels.filter(l => l !== '-'))
    and('i.id IN (SELECT il.issue_id FROM issue_labels il JOIN labels l ON l.id = il.label_id WHERE l.name = ?)', label)
  if (query.assignee === '-')
    and('NOT EXISTS (SELECT 1 FROM issue_assignees ia WHERE ia.issue_id = i.id)')
  else if (query.assignee)
    and('i.id IN (SELECT ia.issue_id FROM issue_assignees ia JOIN users u ON u.id = ia.user_id WHERE u.name = ?)', String(query.assignee))
  if (query.author)
    and('i.author_id = (SELECT id FROM users WHERE name = ?)', String(query.author))
  if (query.milestone === '-')
    and('i.milestone_id IS NULL')
  else if (query.milestone)
    and('i.milestone_id = ?', Number(query.milestone) || 0)
  const q = String(query.q ?? '').trim()
  if (q) {
    const [found, words] = holdsWords(`i.title || ' ' || i.body`, q)
    and(`((${found}) OR i.number = ?)`, ...words, Number(/^#?(\d+)$/.exec(q)?.[1] ?? 0))
  }
  const counts = one<{ open: number, closed: number }>(
    `SELECT count(*) FILTER (WHERE i.closed_at IS NULL) AS open, count(*) FILTER (WHERE i.closed_at IS NOT NULL) AS closed
     ${countJoins(where)} WHERE i.repo_id = ? AND ${where.join(' AND ')}`,
    repoId,
    ...params,
  )!
  const state = String(query.state ?? 'open')
  if (state !== 'all')
    where.push(state === 'merged' ? 'p.merged_at IS NOT NULL' : state === 'closed' ? 'i.closed_at IS NOT NULL' : 'i.closed_at IS NULL')
  const total = state === 'all' ? counts.open + counts.closed : state === 'merged' ? countIssues(repoId, where, params) : state === 'closed' ? counts.closed : counts.open
  const issues = queryIssues(repoId, where, params, PAGE_SIZE, { offset: pageOffset(query.page), order: named(ORDERS, query.sort, 'newest') })
  return { counts, pages: Math.ceil(total / PAGE_SIZE), issues }
}

/** How many issues a repo keeps on top of its list. */
export const MAX_PINS = 3

/** The issues pinned to the top of a repo's list, as far as the user can see them. */
export function pinnedIssues(repoId: number, user: SessionUser | undefined) {
  const see = seeConfidential(user)
  return queryIssues(repoId, ['i.pinned_at IS NOT NULL', see.where], see.params, MAX_PINS, { order: 'i.pinned_at' })
}

/** Issue id → its labels. */
export function labelsOf(issueIds: number[]) {
  const map = new Map<number, Label[]>()
  if (!issueIds.length)
    return map
  // ponytail: one placeholder per issue; SQLite allows 32k, and lists stop at a few hundred.
  const rows = all<Label & { issueId: number }>(
    `SELECT il.issue_id AS issueId, l.id, l.name, l.color, l.description FROM issue_labels il JOIN labels l ON l.id = il.label_id
     WHERE il.issue_id IN (${issueIds.map(() => '?').join(',')}) ORDER BY l.name`,
    ...issueIds,
  )
  for (const { issueId, ...label } of rows)
    map.set(issueId, [...(map.get(issueId) ?? []), label])
  return map
}

/** Issue id → the names of the people on it. */
export function assigneesOf(issueIds: number[]) {
  const map = new Map<number, string[]>()
  if (!issueIds.length)
    return map
  const rows = all<{ issueId: number, name: string }>(
    `SELECT ia.issue_id AS issueId, u.name FROM issue_assignees ia JOIN users u ON u.id = ia.user_id
     WHERE ia.issue_id IN (${issueIds.map(() => '?').join(',')}) ORDER BY u.name`,
    ...issueIds,
  )
  for (const { issueId, name } of rows)
    map.set(issueId, [...(map.get(issueId) ?? []), name])
  return map
}

/** Issue id → how many of the tasks in its text are done; only those with any. */
function tasksOf(issueIds: number[]) {
  const rows = issueIds.length
    ? all<{ id: number, body: string }>(
        `SELECT id, body FROM issues WHERE id IN (${issueIds.map(() => '?').join(',')}) AND (instr(body, '[ ]') OR instr(body, '[x]') OR instr(body, '[X]'))`,
        ...issueIds,
      )
    : []
  return new Map(rows.map(r => [r.id, countTasks(r.body)]))
}

/** Replaces the people on an issue with these (user names; a 400 for one that doesn't exist). */
export function setAssignees(issueId: number, names: string[]) {
  run('DELETE FROM issue_assignees WHERE issue_id = ?', issueId)
  for (const name of new Set(names))
    run('INSERT INTO issue_assignees (issue_id, user_id) VALUES (?, ?)', issueId, userId(name))
}

/** Replaces an issue's labels with these (ids of the repo's own labels only). */
export function setLabels(issueId: number, repoId: number, labelIds: number[]) {
  run('DELETE FROM issue_labels WHERE issue_id = ?', issueId)
  for (const id of new Set(labelIds))
    run('INSERT INTO issue_labels (issue_id, label_id) SELECT ?, id FROM labels WHERE id = ? AND repo_id = ?', issueId, id, repoId)
}

/** A user's id by name, or a 400 naming them. */
export function userId(name: string) {
  const id = one<{ id: number }>(`SELECT id FROM users WHERE kind = 'user' AND name = ?`, name)?.id
  if (!id)
    throw createError({ statusCode: 400, message: t('No user {name}', { name }) })
  return id
}

/**
 * Issue and comment text as HTML: markdown, with #12 linking to that issue, acme/site#12 to another repo's, @name to
 * that person, @acme/team to that organization's teams and a commit's SHA to it. Relative links point into the default branch.
 */
export function renderIssueText(source: string, repo: { owner: string, name: string }, defaultRef: string) {
  // More names than any text means to mention: the first hundred.
  const names = [...mentionsIn(source), ...teamsIn(source).map(teamOwner)].slice(0, 100)
  const people = names.length ? all<{ name: string }>(`SELECT name FROM users WHERE name IN (${names.map(() => '?').join(', ')})`, ...names) : []
  const full = `${repo.owner}/${repo.name}`
  return renderMarkdown(source, { repo: full, ref: defaultRef || 'main', dir: '', rootIsRepo: false, references: { repo: full, people: new Map(people.map(p => [p.name.toLowerCase(), p.name])) } })
}

export const TIME_COLUMNS = `t.id, u.name AS user, t.started_at AS startedAt, t.seconds, t.note`

/** Time entries matching `where` (SQL on t, i, r, o, u), newest first, with their issue; TIME_PAGE to a page. */
export function queryTime(where: string[], params: SQLInputValue[], page: unknown = 1): TimeEntry[] {
  return all<Omit<TimeEntry, 'issue'> & { owner: string, repo: string, number: number, title: string }>(
    `SELECT ${TIME_COLUMNS}, o.name AS owner, r.name AS repo, i.number, i.title
     FROM time_entries t JOIN users u ON u.id = t.user_id JOIN issues i ON i.id = t.issue_id
     JOIN repos r ON r.id = i.repo_id JOIN users o ON o.id = r.owner_id
     WHERE ${where.length ? where.join(' AND ') : '1'} ORDER BY t.started_at DESC, t.id DESC LIMIT ? OFFSET ?`,
    ...params,
    TIME_PAGE,
    (whole(page, 1) - 1) * TIME_PAGE,
  ).map(({ owner, repo, number, title, ...t }) => ({ ...t, issue: { owner, repo, number, title } }))
}
