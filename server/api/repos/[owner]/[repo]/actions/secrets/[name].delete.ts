/** Removes a secret, or with ?variable a variable. */
export default defineEventHandler(async event => {
  const { repo } = await openRepo(event, 'maintain')
  const name = getRouterParam(event, 'name') ?? ''
  const secret = getQuery(event).variable === undefined
  if (removeSecret('repo', repo.id, name, secret))
    audit(event, secret ? 'repo.secret_removed' : 'repo.variable_removed', repoTarget(repo), { name })
  return { ok: true }
})
