/** Discards your review: the line comments waiting in it go. */
export default defineEventHandler(async event => {
  const user = requireUser(event)
  const { issue } = await openPull(event)
  run('DELETE FROM comments WHERE issue_id = ? AND author_id = ? AND pending = 1', issue.id, user.id)
  return { ok: true }
})
