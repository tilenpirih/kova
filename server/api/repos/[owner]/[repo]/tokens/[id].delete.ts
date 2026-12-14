export default defineEventHandler(async event => {
  const { repo } = await openRepo(event, 'admin')
  const bot = Number(getRouterParam(event, 'id'))
  revokeBot({ repoId: repo.id }, bot)
  audit(event, 'repo.token_revoked', repoTarget(repo), { login: one<{ name: string }>('SELECT name FROM users WHERE id = ?', bot)?.name })
  return { ok: true }
})
