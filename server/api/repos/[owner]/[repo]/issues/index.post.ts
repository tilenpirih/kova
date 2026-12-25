import { z } from 'zod'

defineRouteMeta({
  openAPI: {
    tags: [
      'Issues',
    ],
    summary: 'Open an issue',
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
                description: 'Markdown',
              },
              labels: {
                type: 'array',
                items: {
                  type: 'integer',
                },
                description: 'Label ids',
              },
              assignees: {
                type: 'array',
                items: {
                  type: 'string',
                },
                description: 'Usernames',
              },
              milestone: {
                type: 'integer',
              },
              dueOn: {
                type: 'string',
                format: 'date',
                description: 'The day it\'s to be done by',
              },
              columnId: {
                type: 'integer',
                description: 'A board column',
              },
            },
            required: [
              'title',
            ],
          },
        },
      },
    },
  },
})

const body = z.object({
  title: z.string().trim().min(1).max(250),
  body: z.string().max(65_536).default(''),
  labels: z.array(z.number().int()).max(50).default([]),
  assignees: z.array(z.string()).max(20).default([]),
  milestone: z.number().int().nullish(),
  dueOn: z.iso.date().nullish(),
  columnId: z.number().int().nullish(),
  /** Seen only by its author, the people on it, and those who can write. */
  confidential: z.boolean().default(false),
})

/** A new issue. Anyone signed in who can see the repo may open one; labels and the rest need write access. */
export default defineEventHandler(async event => {
  const user = requireUser(event)
  const { repo, access } = await openRepo(event)
  const input = await readValidatedBody(event, body.parse)
  const writer = hasAccess(access, 'write')
  const { number, id } = transaction(() => {
    const next = nextNumber(repo.id)
    const id = insert(
      `INSERT INTO issues (repo_id, number, title, body, author_id, milestone_id, column_id, position, due_on, confidential)
       VALUES (?, ?, ?, ?, ?, (SELECT id FROM milestones WHERE id = ? AND repo_id = ?), (SELECT id FROM board_columns WHERE id = ? AND repo_id = ?), ?, ?, ?)`,
      repo.id,
      next,
      input.title,
      input.body,
      user.id,
      writer ? input.milestone ?? null : null,
      repo.id,
      writer ? input.columnId ?? null : null,
      repo.id,
      // New issues go to the top of their column.
      -Date.now() / 1000,
      writer ? input.dueOn ?? null : null,
      Number(input.confidential),
    )
    if (writer) {
      setLabels(id, repo.id, input.labels)
      setAssignees(id, input.assignees)
    }
    return { number: next, id }
  })
  issueEvent(repo, id, 'opened', user.id)
  return { number }
})
