/** Adds or replaces a secret (secrets.NAME in workflows) or variable (vars.NAME). */
export default defineEventHandler(async event => {
  const { repo } = await openRepo(event, 'maintain')
  const input = await readValidatedBody(event, secretBody.parse)
  saveSecret('repo', repo.id, input)
  audit(event, input.secret ? 'repo.secret_set' : 'repo.variable_set', repoTarget(repo), { name: input.name })
  return { name: input.name }
})
