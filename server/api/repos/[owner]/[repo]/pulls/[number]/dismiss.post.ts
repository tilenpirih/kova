import { z } from 'zod'

const body = z.object({ name: z.string().trim().min(1) })

defineRouteMeta({
  openAPI: {
    tags: ['Pull requests'],
    summary: 'Dismiss a review: it stays in the thread, but its approval or its wish for changes counts no more',
  },
})

/**
 * Someone's review doesn't count any more: they asked for changes and are away, or gone. For those who run the
 * repository (they set what its branches ask for), and whoever wrote it.
 */
export default defineEventHandler(async event => {
  const user = requireUser(event)
  const { repo, issue, pull, access } = await openPull(event)
  const reviewer = userId((await readValidatedBody(event, body.parse)).name)
  if (reviewer !== user.id && !hasAccess(access, 'maintain'))
    throw createError({ statusCode: 403, message: t('You need {need} access to this repository', { need: 'maintain' }) })
  if (pull.mergedAt || issue.closedAt)
    throw createError({ statusCode: 409, message: t('This pull request isn\'t open any more') })
  // As it's written, not as it was typed.
  const { name } = one<{ name: string }>('SELECT name FROM users WHERE id = ?', reviewer)!
  const review = transaction(() => {
    // Their last word; an earlier one doesn't come back in its place (reviews).
    const last = one<{ id: number, stale: number }>(`SELECT id, stale FROM comments WHERE issue_id = ? AND author_id = ? AND kind IN ('approved', 'changes_requested') ORDER BY id DESC LIMIT 1`, issue.id, reviewer)
    if (!last || last.stale)
      throw createError({ statusCode: 404, message: t('{name} has no review that counts', { name }) })
    run('UPDATE comments SET stale = 2 WHERE id = ?', last.id)
    run('INSERT INTO comments (issue_id, author_id, body, kind) VALUES (?, ?, ?, \'dismissed\')', issue.id, user.id, name)
    run('UPDATE issues SET updated_at = ? WHERE id = ?', now(), issue.id)
    return last.id
  })
  reviewDismissedEvent(repo, issue.id, reviewer, review, user.id)
  // It may have been all that kept it from merging.
  await tryAutoMerge(issue.id)
  return { ok: true }
})
