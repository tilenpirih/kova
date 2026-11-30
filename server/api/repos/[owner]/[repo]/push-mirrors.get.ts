/** The repo's push mirrors, for its settings: where, when last pushed, what went wrong. Never the password. */
export default defineEventHandler(async event => {
  const { repo } = await openRepo(event, 'maintain')
  return all<{ id: number, url: string, username: string, syncedAt: string | null, error: string | null }>(
    'SELECT id, url, username, synced_at AS syncedAt, error FROM push_mirrors WHERE repo_id = ? ORDER BY id',
    repo.id,
  )
})
