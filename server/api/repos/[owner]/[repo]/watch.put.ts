/** Watch a repo: its issues and pull requests notify you, and its activity is in your feed. */
export default defineEventHandler(async event => {
  const user = requireUser(event)
  // Archived repos can be watched; it changes nothing in them.
  const { repo } = await openRepo(event, 'read', { archived: true })
  run('INSERT OR IGNORE INTO watches (user_id, repo_id) VALUES (?, ?)', user.id, repo.id)
  return { ok: true }
})
