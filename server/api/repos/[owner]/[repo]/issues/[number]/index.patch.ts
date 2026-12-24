import { z } from 'zod'

defineRouteMeta({
  openAPI: {
    tags: [
      'Issues',
    ],
    summary: 'Change an issue or pull request: title, text, state, labels, people, milestone, estimate',
    parameters: [
      {
        in: 'path',
        name: 'owner',
        required: true,
        schema: {
          type: 'string',
        },
      },
      {
        in: 'path',
        name: 'repo',
        required: true,
        schema: {
          type: 'string',
        },
      },
      {
        in: 'path',
        name: 'number',
        required: true,
        schema: {
          type: 'integer',
        },
      },
    ],
    requestBody: {
      required: true,
      content: {
        'application/json': {
          schema: {
            type: 'object',
            properties: {
              title: {
                type: 'string',
              },
              body: {
                type: 'string',
              },
              state: {
                type: 'string',
                enum: [
                  'open',
                  'closed',
                ],
              },
              labels: {
                type: 'array',
                items: {
                  type: 'integer',
                },
              },
              assignees: {
                type: 'array',
                items: {
                  type: 'string',
                },
              },
              milestone: {
                type: [
                  'integer',
                  'null',
                ],
              },
              estimateMinutes: {
                type: [
                  'integer',
                  'null',
                ],
              },
              columnId: {
                type: [
                  'integer',
                  'null',
                ],
              },
              position: {
                type: 'number',
              },
            },
            required: [],
          },
        },
      },
    },
  },
})

const body = z.object({
  title: z.string().trim().min(1).max(250).optional(),
  body: z.string().max(65_536).optional(),
  state: z.enum(['open', 'closed']).optional(),
  labels: z.array(z.number().int()).max(50).optional(),
  assignees: z.array(z.string()).max(20).optional(),
  milestone: z.number().int().nullable().optional(),
  estimateMinutes: z.number().int().min(0).max(100_000).nullable().optional(),
  columnId: z.number().int().nullable().optional(),
  position: z.number().optional(),
  confidential: z.boolean().optional(),
  /** Comes back every day, week or month from `at` (a copy opens then); null stops it. */
  repeat: z.object({ every: z.enum(['daily', 'weekly', 'monthly']), at: z.iso.datetime({ offset: true }) }).nullable().optional(),
})

/**
 * Changes an issue. Its author may edit the title and text and close or reopen it; everything else needs write
 * access. Closing and reopening leave a line in the thread. Moving it to the board's last column closes it.
 */
export default defineEventHandler(async event => {
  const user = requireUser(event)
  const { repo, access, issue } = await openIssue(event)
  const input = await readValidatedBody(event, body.parse)
  const writer = hasAccess(access, 'write')
  const author = issue.authorId === user.id
  const metadata = ['labels', 'assignees', 'milestone', 'estimateMinutes', 'columnId', 'position', 'repeat'].some(k => k in input)
  if ((!writer && !author) || (!writer && metadata))
    throw createError({ statusCode: 403, message: t('You need write access to this repository') })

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
    if (input.assignees) {
      const before = new Set(all<{ id: number }>('SELECT user_id AS id FROM issue_assignees WHERE issue_id = ?', issue.id).map(r => r.id))
      setAssignees(issue.id, input.assignees)
      added = all<{ id: number }>('SELECT user_id AS id FROM issue_assignees WHERE issue_id = ?', issue.id).map(r => r.id).filter(id => !before.has(id))
    }
    if (input.milestone !== undefined)
      set('milestone_id', input.milestone === null ? null : one<{ id: number }>('SELECT id FROM milestones WHERE id = ? AND repo_id = ?', input.milestone, repo.id)?.id ?? null)
    if (input.repeat !== undefined) {
      set('repeat', input.repeat?.every ?? null)
      set('repeat_at', input.repeat ? new Date(input.repeat.at).toISOString().replace(/\.\d+Z$/, 'Z') : null)
    }
    if (input.estimateMinutes !== undefined)
      set('estimate_minutes', input.estimateMinutes)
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
    set('updated_at', now())
    if (state && (state === 'closed') !== !!issue.closedAt) {
      set('closed_at', state === 'closed' ? now() : null)
      run('INSERT INTO comments (issue_id, author_id, body, kind) VALUES (?, ?, \'\', ?)', issue.id, user.id, state === 'closed' ? 'closed' : 'reopened')
      return state
    }
  })
  assignedEvent(repo, issue.id, added, user.id)
  if (changed)
    issueEvent(repo, issue.id, changed === 'closed' ? 'closed' : 'reopened', user.id)
  return { ok: true }
})
