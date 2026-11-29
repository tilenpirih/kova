/** The repo's kanban board (repoBoard), and whether the viewer may move things on it. */
export default defineEventHandler(async event => {
  const { repo, access } = await openRepo(event)
  const canWrite = hasAccess(access, 'write')
  return { ...repoBoard(repo, canWrite), canWrite }
})
