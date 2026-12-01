export default defineEventHandler(async event => {
  const { repo } = await openRepo(event, 'admin')
  revokeBot({ repoId: repo.id }, Number(getRouterParam(event, 'id')))
  return { ok: true }
})
