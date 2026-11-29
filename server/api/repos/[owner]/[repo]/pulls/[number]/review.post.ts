import { z } from 'zod'

const body = z.object({ state: z.enum(['approved', 'changes_requested']), body: z.string().max(65_536).default('') })

/** A review: approve, or ask for changes, with an optional comment. Not on your own pull request. */
export default defineEventHandler(async event => {
  const user = requireUser(event)
  const { issue, context, repo } = await openPull(event)
  const detail = await pullDetail(context)
  if (!detail.canReview)
    throw createError({ statusCode: 403, statusMessage: issue.authorId === user.id ? 'Not on your own pull request' : 'You can\'t review this pull request' })
  const input = await readValidatedBody(event, body.parse)
  const id = insert('INSERT INTO comments (issue_id, author_id, body, kind) VALUES (?, ?, ?, ?)', issue.id, user.id, input.body, input.state)
  run('UPDATE issues SET updated_at = ? WHERE id = ?', now(), issue.id)
  commentEvent(repo, issue.id, id, user.id)
  return { ok: true }
})
