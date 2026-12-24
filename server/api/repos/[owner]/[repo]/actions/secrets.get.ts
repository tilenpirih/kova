/** The repo's CI secrets (names only: their values never come back) and variables. */
export default defineEventHandler(async event => {
  const { repo } = await openRepo(event, 'maintain')
  return listSecrets('repo', repo.id)
})
