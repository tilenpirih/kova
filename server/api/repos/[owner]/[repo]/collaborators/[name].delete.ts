/** Takes a user's own role in this repo away; what they have through the owner or organization stays. */
export default defineEventHandler(async event => {
  const { repo } = await openRepo(event, 'admin')
  run('DELETE FROM collaborators WHERE repo_id = ? AND user_id = ?', repo.id, userId(getRouterParam(event, 'name') ?? ''))
  return { ok: true }
})
