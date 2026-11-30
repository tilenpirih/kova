/** A commit's line comment goes: its author's, or anyone's for those with write access. */
export default defineEventHandler(async event => {
  const user = requireUser(event)
  const { repo, access } = await openRepo(event)
  const id = Number(getRouterParam(event, 'id'))
  const comment = one<{ authorId: number | null }>('SELECT author_id AS authorId FROM commit_comments WHERE id = ? AND repo_id = ?', id, repo.id)
  if (!comment)
    throw createError({ statusCode: 404, statusMessage: 'No such comment' })
  if (comment.authorId !== user.id && !hasAccess(access, 'write'))
    throw createError({ statusCode: 403, statusMessage: 'Only its author can delete this comment' })
  run('DELETE FROM commit_comments WHERE id = ?', id)
  return { ok: true }
})
