/** Unprotects a branch or pattern. */
export default defineEventHandler(async event => {
  const { repo } = await openRepo(event, 'maintain')
  run('DELETE FROM protected_branches WHERE id = ? AND repo_id = ?', Number(getRouterParam(event, 'id')), repo.id)
  return { ok: true }
})
