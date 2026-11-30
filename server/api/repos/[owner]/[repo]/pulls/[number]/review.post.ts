import { z } from 'zod'

const body = z.object({ state: z.enum(['comment', 'approved', 'changes_requested']), body: z.string().max(65_536).default('') })

/**
 * A review: approve, ask for changes (not on your own pull request), or just comment; it sends the line comments
 * waiting in your review along with it, as one event (one notification).
 */
export default defineEventHandler(async event => {
  const user = requireUser(event)
  const { issue, context, repo } = await openPull(event)
  const input = await readValidatedBody(event, body.parse)
  if (input.state !== 'comment' && !(await pullDetail(context)).canReview)
    throw createError({ statusCode: 403, statusMessage: issue.authorId === user.id ? 'Not on your own pull request' : 'You can\'t review this pull request' })
  const id = transaction(() => {
    const pending = all<{ id: number }>('SELECT id FROM comments WHERE issue_id = ? AND author_id = ? AND pending = 1 ORDER BY id', issue.id, user.id)
    if (input.state === 'comment' && !input.body.trim() && !pending.length)
      throw createError({ statusCode: 400, statusMessage: 'Nothing to send: write something or comment on a line' })
    // Sent now: dated now, so they read in order with the review.
    run('UPDATE comments SET pending = 0, created_at = ? WHERE issue_id = ? AND author_id = ? AND pending = 1', now(), issue.id, user.id)
    run('UPDATE issues SET updated_at = ? WHERE id = ?', now(), issue.id)
    if (input.state === 'comment' && !input.body.trim())
      return pending[0]!.id
    return insert('INSERT INTO comments (issue_id, author_id, body, kind) VALUES (?, ?, ?, ?)', issue.id, user.id, input.body, input.state)
  })
  commentEvent(repo, issue.id, id, user.id)
  return { ok: true }
})
