import { z } from 'zod'

defineRouteMeta({
  openAPI: {
    tags: [
      'Issues',
    ],
    summary: 'Comment on an issue or pull request (a line comment with path, line and side)',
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
              body: {
                type: 'string',
                description: 'Markdown',
              },
              path: {
                type: 'string',
              },
              line: {
                type: 'integer',
              },
              side: {
                type: 'string',
                enum: [
                  'additions',
                  'deletions',
                ],
              },
              pending: {
                type: 'boolean',
                description: 'Hold it for a review',
              },
            },
            required: [
              'body',
            ],
          },
        },
      },
    },
  },
})

const body = z.object({
  body: z.string().trim().min(1).max(65_536),
  // On a line of a pull request's diff.
  path: z.string().min(1).max(4096).optional(),
  line: z.number().int().min(1).optional(),
  // On several lines: the first (line is the last).
  startLine: z.number().int().min(1).optional(),
  side: z.enum(['additions', 'deletions']).optional(),
  // A line comment kept for a review, sent with it (review.post.ts).
  pending: z.boolean().optional(),
})

/**
 * A comment, or on a pull request also one on a line of its diff (remembering the head commit it was written on), on
 * its own or pending in the author's review.
 */
export default defineEventHandler(async event => {
  const user = requireUser(event)
  const { issue, repo, access, dir } = await openIssue(event)
  assertUnlocked(issue, access)
  const input = await readValidatedBody(event, body.parse)
  let commitSha: string | null = null
  if (input.path) {
    const pull = findPull(issue.id)
    if (!pull || !input.line || !input.side)
      throw createError({ statusCode: 400, message: t('Line comments are for pull requests: a path, line and side') })
    commitSha = (await pullDetail({ dir, repo, access, issue, pull, user })).headSha
  }
  const pending = !!input.path && !!input.pending
  const id = insert(
    'INSERT INTO comments (issue_id, author_id, body, path, line, side, commit_sha, pending, start_line) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
    issue.id,
    user.id,
    input.body,
    input.path ?? null,
    input.path ? input.line! : null,
    input.path ? input.side! : null,
    commitSha,
    pending ? 1 : 0,
    input.path && input.startLine && input.startLine < input.line! ? input.startLine : null,
  )
  if (pending)
    return { id }
  run('UPDATE issues SET updated_at = ? WHERE id = ?', now(), issue.id)
  commentEvent(repo, issue.id, id, user.id)
  return { id }
})
