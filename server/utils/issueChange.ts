import type { IssueRow } from './issues'
import type { RepoRow } from './repo'
import { z } from 'zod'

/** What PATCH /issues/:n takes. */
export const issueChange = z.object({
  title: z.string().trim().min(1).max(250).optional(),
  body: z.string().max(65_536).optional(),
  state: z.enum(['open', 'closed']).optional(),
  labels: z.array(z.number().int()).max(50).optional(),
  assignees: z.array(z.string()).max(20).optional(),
  milestone: z.number().int().nullable().optional(),
  estimateMinutes: z.number().int().min(0).max(100_000).nullable().optional(),
  /** The day it's to be done by. */
  dueOn: z.iso.date().nullable().optional(),
  columnId: z.number().int().nullable().optional(),
  position: z.number().optional(),
  confidential: z.boolean().optional(),
  /** On top of the repo's list. */
  pinned: z.boolean().optional(),
  /** Only people with write access comment and react. */
  locked: z.boolean().optional(),
  /** Comes back every day, week or month from `at` (a copy opens then); null stops it. */
  repeat: z.object({ every: z.enum(['daily', 'weekly', 'monthly']), at: z.iso.datetime({ offset: true }) }).nullable().optional(),
})

/** Fields only people with write access change; an issue's author may change the rest. */
export const ISSUE_METADATA = ['labels', 'assignees', 'milestone', 'estimateMinutes', 'dueOn', 'columnId', 'position', 'repeat', 'pinned', 'locked']

/**
 * A card dropped between two is put half-way, and after some thirty drops into the same gap there's no number left in
 * it: once it's this tight, the cards after it move along by one, and it by half. The board asks again then (isTight).
 * ponytail: only within its own repo's column; on an organization's board the next card may be another repo's.
 */
function makeRoom(issueId: number, position: number) {
  const after = `column_id = (SELECT column_id FROM issues WHERE id = ?) AND id <> ? AND position > ?`
  if (!one(`SELECT 1 FROM issues WHERE ${after} AND position < ?`, issueId, issueId, position, position + TIGHT_GAP))
    return
  run(`UPDATE issues SET position = position + 1 WHERE ${after}`, issueId, issueId, position)
  run('UPDATE issues SET position = position + 0.5 WHERE id = ?', issueId)
}

/**
 * Changes an issue or pull request, with its events and the lines in its thread; who may do what is the caller's to
 * check. Moving it to the board's last column closes it.
 */
export function changeIssue(repo: RepoRow, issue: Pick<IssueRow, 'id' | 'closedAt' | 'lockedAt'>, input: z.infer<typeof issueChange>, userId: number) {
  const merged = !!findPull(issue.id)?.mergedAt
  if (merged && input.state === 'open')
    throw createError({ statusCode: 409, message: t('It\'s merged: more changes need a new pull request') })

  let added: number[] = []
  const changed = transaction(() => {
    const set = (column: string, value: string | number | null) => run(`UPDATE issues SET ${column} = ? WHERE id = ?`, value, issue.id)
    if (input.title !== undefined)
      set('title', input.title)
    if (input.body !== undefined)
      set('body', input.body)
    // Issues only: a pull request's code is the repo's to see.
    if (input.confidential !== undefined && !findPull(issue.id))
      set('confidential', Number(input.confidential))
    if (input.pinned !== undefined && !findPull(issue.id)) {
      if (input.pinned && one<{ n: number }>('SELECT count(*) AS n FROM issues WHERE repo_id = ? AND pinned_at IS NOT NULL AND id <> ?', repo.id, issue.id)!.n >= MAX_PINS)
        throw createError({ statusCode: 409, message: t('{count} issues are pinned already: unpin one first', { count: MAX_PINS }) })
      set('pinned_at', input.pinned ? now() : null)
    }
    if (input.locked !== undefined && input.locked === !issue.lockedAt) {
      set('locked_at', input.locked ? now() : null)
      run('INSERT INTO comments (issue_id, author_id, body, kind) VALUES (?, ?, \'\', ?)', issue.id, userId, input.locked ? 'locked' : 'unlocked')
    }
    if (input.assignees) {
      const before = new Set(all<{ id: number }>('SELECT user_id AS id FROM issue_assignees WHERE issue_id = ?', issue.id).map(r => r.id))
      setAssignees(issue.id, input.assignees)
      added = all<{ id: number }>('SELECT user_id AS id FROM issue_assignees WHERE issue_id = ?', issue.id).map(r => r.id).filter(id => !before.has(id))
    }
    if (input.milestone !== undefined)
      set('milestone_id', input.milestone === null ? null : one<{ id: number }>('SELECT id FROM milestones WHERE id = ? AND repo_id = ?', input.milestone, repo.id)?.id ?? null)
    if (input.repeat !== undefined) {
      set('repeat', input.repeat?.every ?? null)
      const at = input.repeat ? new Date(input.repeat.at).toISOString().replace(/\.\d+Z$/, 'Z') : null
      set('repeat_at', at)
      set('repeat_from', at)
    }
    if (input.estimateMinutes !== undefined)
      set('estimate_minutes', input.estimateMinutes)
    if (input.dueOn !== undefined && !findPull(issue.id)) {
      const before = one<{ dueOn: string | null }>('SELECT due_on AS dueOn FROM issues WHERE id = ?', issue.id)?.dueOn ?? null
      set('due_on', input.dueOn)
      if (input.dueOn !== before)
        run('INSERT INTO comments (issue_id, author_id, body, kind) VALUES (?, ?, ?, \'due\')', issue.id, userId, input.dueOn ?? '')
    }
    if (input.position !== undefined)
      set('position', input.position)
    if (input.labels)
      setLabels(issue.id, repo.id, input.labels)

    let state = input.state
    if (input.columnId !== undefined) {
      const column = input.columnId === null
        ? undefined
        : one<{ id: number, last: number }>(
            `SELECT id, position = (SELECT max(position) FROM board_columns WHERE repo_id = ?) AS last FROM board_columns WHERE id = ? AND repo_id = ?`,
            repo.id,
            input.columnId,
            repo.id,
          )
      set('column_id', column?.id ?? null)
      // The last column is "done".
      if (column && !merged)
        state ??= column.last ? 'closed' : 'open'
    }
    if (input.position !== undefined)
      makeRoom(issue.id, input.position)
    set('updated_at', now())
    if (state && (state === 'closed') !== !!issue.closedAt) {
      set('closed_at', state === 'closed' ? now() : null)
      run('INSERT INTO comments (issue_id, author_id, body, kind) VALUES (?, ?, \'\', ?)', issue.id, userId, state === 'closed' ? 'closed' : 'reopened')
      return state
    }
  })
  assignedEvent(repo, issue.id, added, userId)
  if (input.body)
    noteMentions(repo, issue.id, userId, input.body)
  if (changed)
    issueEvent(repo, issue.id, changed === 'closed' ? 'closed' : 'reopened', userId)
}
