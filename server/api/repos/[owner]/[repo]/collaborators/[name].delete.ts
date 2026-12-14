/** Takes a user's own role in this repo away; what they have through the owner or organization stays. */
export default defineEventHandler(async event => {
  const { repo } = await openRepo(event, 'admin')
  const name = getRouterParam(event, 'name') ?? ''
  if (run('DELETE FROM collaborators WHERE repo_id = ? AND user_id = ?', repo.id, userId(name)).changes)
    audit(event, 'repo.collaborator', repoTarget(repo), { name, role: null })
  return { ok: true }
})
