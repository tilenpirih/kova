/** The repo's access tokens (bots), for its admins. */
export default defineEventHandler(async event => {
  const { repo } = await openRepo(event, 'admin')
  return botsOf({ repoId: repo.id })
})
