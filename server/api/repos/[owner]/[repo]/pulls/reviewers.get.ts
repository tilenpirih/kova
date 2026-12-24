defineRouteMeta({
  openAPI: {
    tags: [
      'Pull requests',
    ],
    summary: 'Who can be asked for a review',
  },
})

/** People who can review a pull request here: those with write access, from wherever it comes. Signed-in users only. */
export default defineEventHandler(async event => {
  requireUser(event)
  const { repo } = await openRepo(event)
  return all<{ name: string }>(
    `SELECT DISTINCT u.name FROM repo_access a JOIN users u ON u.id = a.user_id
     WHERE a.repo_id = ? AND a.role IN ('write', 'maintain', 'admin') AND u.kind = 'user' AND u.disabled_at IS NULL AND ${NOT_BOT} ORDER BY u.name`,
    repo.id,
  ).map(u => u.name)
})
