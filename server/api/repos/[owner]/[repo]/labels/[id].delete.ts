export default defineEventHandler(async event => {
  const { repo, access } = await openRepo(event)
  requireWrite(access)
  run('DELETE FROM labels WHERE id = ? AND repo_id = ?', Number(getRouterParam(event, 'id')), repo.id)
  return { ok: true }
})
