import { z } from 'zod'

defineRouteMeta({
  openAPI: {
    tags: ['Issues'],
    summary: 'React to an issue, a pull request or one of its comments with an emoji, or take it back',
    parameters: [
      { in: 'path', name: 'owner', required: true, schema: { type: 'string' } },
      { in: 'path', name: 'repo', required: true, schema: { type: 'string' } },
      { in: 'path', name: 'number', required: true, schema: { type: 'integer' } },
    ],
    requestBody: {
      required: true,
      content: {
        'application/json': {
          schema: {
            type: 'object',
            required: ['emoji', 'on'],
            properties: {
              emoji: { type: 'string', enum: ['👍', '👎', '😄', '🎉', '😕', '❤️', '🚀', '👀'] },
              on: { type: 'boolean', description: 'false takes it back' },
              comment: { type: 'integer', description: 'The comment\'s id; without it, the issue\'s own text' },
            },
          },
        },
      },
    },
  },
})

const body = z.object({ emoji: z.enum(REACTIONS), on: z.boolean(), comment: z.number().int().optional() })

export default defineEventHandler(async event => {
  const user = requireUser(event)
  const { issue, access } = await openIssue(event)
  assertUnlocked(issue, access)
  const { emoji, on, comment } = await readValidatedBody(event, body.parse)
  // Not on someone's review comment before they send it: only they see it.
  if (comment !== undefined && !one(`SELECT 1 FROM comments WHERE id = ? AND issue_id = ? AND pending = 0 AND kind IN ('comment', 'approved', 'changes_requested')`, comment, issue.id))
    throw createError({ statusCode: 404, message: t('No such comment') })
  if (on)
    run('INSERT OR IGNORE INTO reactions (issue_id, comment_id, user_id, emoji) VALUES (?, ?, ?, ?)', issue.id, comment ?? null, user.id, emoji)
  else
    run('DELETE FROM reactions WHERE issue_id = ? AND coalesce(comment_id, 0) = ? AND user_id = ? AND emoji = ?', issue.id, comment ?? 0, user.id, emoji)
  return { ok: true }
})
