/** Its issues stay, without a milestone. */
export default defineEventHandler(async event => {
  const { repo, access } = await openRepo(event)
  requireWrite(access)
  run('DELETE FROM milestones WHERE id = ? AND repo_id = ?', Number(getRouterParam(event, 'id')), repo.id)
  return { ok: true }
})
