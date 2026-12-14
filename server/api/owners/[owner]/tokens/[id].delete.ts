export default defineEventHandler(event => {
  const org = openOwner(event)
  requireOrgOwner(event, org)
  const bot = Number(getRouterParam(event, 'id'))
  revokeBot({ orgId: org.id }, bot)
  audit(event, 'org.token_revoked', { type: 'org', id: org.id, name: org.name }, { login: one<{ name: string }>('SELECT name FROM users WHERE id = ?', bot)?.name })
  return { ok: true }
})
