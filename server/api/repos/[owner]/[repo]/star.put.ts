export default defineEventHandler(async event => {
  const user = requireUser(event)
  const { repo } = await openRepo(event, 'read', { archived: true })
  run('INSERT OR IGNORE INTO stars (user_id, repo_id) VALUES (?, ?)', user.id, repo.id)
  return { ok: true }
})
