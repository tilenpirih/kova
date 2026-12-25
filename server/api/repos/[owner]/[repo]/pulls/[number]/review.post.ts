import { z } from 'zod'

const body = z.object({ state: z.enum(['comment', 'approved', 'changes_requested']), body: z.string().max(65_536).default(''), sha: z.string().regex(/^[0-9a-f]{40,64}$/).optional() })

/**
 * A review: approve, ask for changes (not on your own pull request), or just comment; it sends the line comments
 * waiting in your review along with it, as one event (one notification).
 */
export default defineEventHandler(async event => {
  const user = requireUser(event)
  const { issue, pull, context, access, repo, dir } = await openPull(event)
  assertUnlocked(issue, access)
  const input = await readValidatedBody(event, body.parse)
  // What they saw: their page's head, which commits may have come after.
  const seen = (input.sha && await refSha(dir, input.sha)) ?? await headCommit(dir, pull)
  let patch: string | null = null
  if (input.state !== 'comment') {
    const detail = await pullDetail(context)
    if (!detail.canReview)
      throw createError({ statusCode: 403, message: issue.authorId === user.id ? t('Not on your own pull request') : t('You can\'t review this pull request') })
    // An approval is of the commits its page showed.
    if (input.state === 'approved') {
      stillAt(detail, input.sha)
      patch = detail.headSha && await approvalOf(dir, detail.base, detail.baseSha, detail.headSha)
    }
  }
  const id = transaction(() => {
    const pending = all<{ id: number }>('SELECT id FROM comments WHERE issue_id = ? AND author_id = ? AND pending = 1 ORDER BY id', issue.id, user.id)
    if (input.state === 'comment' && !input.body.trim() && !pending.length)
      throw createError({ statusCode: 400, message: t('Nothing to send: write something or comment on a line') })
    // Sent now: dated now, so they read in order with the review.
    run('UPDATE comments SET pending = 0, created_at = ? WHERE issue_id = ? AND author_id = ? AND pending = 1', now(), issue.id, user.id)
    run('UPDATE issues SET updated_at = ? WHERE id = ?', now(), issue.id)
    if (seen)
      run('INSERT INTO reviewed_heads (issue_id, user_id, sha) VALUES (?, ?, ?) ON CONFLICT DO UPDATE SET sha = excluded.sha', issue.id, user.id, seen)
    // What they were asked for.
    run('DELETE FROM review_requests WHERE issue_id = ? AND user_id = ?', issue.id, user.id)
    if (input.state === 'comment' && !input.body.trim())
      return pending[0]!.id
    return insert('INSERT INTO comments (issue_id, author_id, body, kind, patch) VALUES (?, ?, ?, ?, ?)', issue.id, user.id, input.body, input.state, patch)
  })
  commentEvent(repo, issue.id, id, user.id)
  if (input.state === 'approved')
    await tryAutoMerge(issue.id)
  return { ok: true }
})
