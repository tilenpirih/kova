/** Removes a webhook and its delivery log. */
export default defineEventHandler(async event => {
  const { repo } = await openRepo(event, 'maintain')
  run('DELETE FROM webhooks WHERE id = ? AND repo_id = ?', Number(getRouterParam(event, 'id')), repo.id)
  return { ok: true }
})
