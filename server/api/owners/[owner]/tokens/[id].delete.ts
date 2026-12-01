export default defineEventHandler(event => {
  const org = openOwner(event)
  requireOrgOwner(event, org)
  revokeBot({ orgId: org.id }, Number(getRouterParam(event, 'id')))
  return { ok: true }
})
