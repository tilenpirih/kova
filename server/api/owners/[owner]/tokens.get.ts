/** The organization's access tokens (bots), for its owners. */
export default defineEventHandler(event => {
  const org = openOwner(event)
  requireOrgOwner(event, org)
  return botsOf({ orgId: org.id })
})
