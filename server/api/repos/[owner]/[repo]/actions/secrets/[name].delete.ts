/** Removes a secret, or with ?variable a variable. */
export default defineEventHandler(async event => {
  const { repo } = await openRepo(event, 'maintain')
  run('DELETE FROM action_secrets WHERE repo_id = ? AND name = ? AND secret = ?', repo.id, getRouterParam(event, 'name') ?? '', getQuery(event).variable === undefined ? 1 : 0)
  return { ok: true }
})
