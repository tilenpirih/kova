/** A comment goes: its author's, or anyone's for those with write access. */
export default defineEventHandler(async event => {
  const user = requireUser(event)
  const { access, issue } = await openIssue(event)
  const id = Number(getRouterParam(event, 'id'))
  const comment = one<{ authorId: number | null }>(`SELECT author_id AS authorId FROM comments WHERE id = ? AND issue_id = ? AND kind = 'comment'`, id, issue.id)
  if (!comment)
    throw createError({ statusCode: 404, statusMessage: 'No such comment' })
  if (comment.authorId !== user.id && !hasAccess(access, 'write'))
    throw createError({ statusCode: 403, statusMessage: 'Only its author can delete this comment' })
  run('DELETE FROM comments WHERE id = ?', id)
  // A thread's last comment takes its "resolved" along: left, the next comment on that line would start resolved.
  run(
    `DELETE FROM resolved_threads AS t WHERE t.issue_id = ? AND NOT EXISTS (SELECT 1 FROM comments c
       WHERE c.issue_id = t.issue_id AND c.path = t.path AND c.side = t.side AND c.line = t.line AND coalesce(c.commit_sha, '') = t.commit_sha)`,
    issue.id,
  )
  return { ok: true }
})
