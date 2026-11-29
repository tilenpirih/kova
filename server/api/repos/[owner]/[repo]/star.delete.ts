export default defineEventHandler(async event => {
  const user = requireUser(event)
  const { repo } = await openRepo(event, 'read', { archived: true })
  run('DELETE FROM stars WHERE user_id = ? AND repo_id = ?', user.id, repo.id)
  return { ok: true }
})
