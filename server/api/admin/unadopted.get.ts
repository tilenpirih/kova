/** Repositories on disk (DATA_DIR/repos) that the database doesn't know: copied in, or from before accounts. */
export default defineEventHandler(async event => {
  requireAdmin(event)
  const onDisk = await listRepos(useRuntimeConfig(event).dataDir)
  return onDisk.filter(r => !findRepo(r.owner, r.name))
})
