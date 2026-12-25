import { z } from 'zod'

const body = z.object({ body: z.string().trim().min(1).max(65_536) })

/** A comment's text, changed by its author (reviews' text too). */
export default defineEventHandler(async event => {
  const user = requireUser(event)
  const { repo, access, issue } = await openIssue(event)
  assertUnlocked(issue, access)
  const id = Number(getRouterParam(event, 'id'))
  const comment = one<{ authorId: number | null }>(
    `SELECT author_id AS authorId FROM comments WHERE id = ? AND issue_id = ? AND kind IN ('comment', 'approved', 'changes_requested')`,
    id,
    issue.id,
  )
  if (!comment)
    throw createError({ statusCode: 404, message: t('No such comment') })
  if (comment.authorId !== user.id)
    throw createError({ statusCode: 403, message: t('Only its author can edit this comment') })
  const input = await readValidatedBody(event, body.parse)
  run('UPDATE comments SET body = ?, edited_at = ? WHERE id = ?', input.body, now(), id)
  noteMentions(repo, issue.id, user.id, input.body)
  return { ok: true }
})
