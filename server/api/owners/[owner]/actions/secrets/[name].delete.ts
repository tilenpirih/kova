/** Removes one of the organization's secrets, or with ?variable a variable. */
export default defineEventHandler(event => {
  const org = openOwner(event)
  requireOrgOwner(event, org)
  const name = getRouterParam(event, 'name') ?? ''
  const secret = getQuery(event).variable === undefined
  if (removeSecret('org', org.id, name, secret))
    audit(event, secret ? 'org.secret_removed' : 'org.variable_removed', { type: 'org', id: org.id, name: org.name }, { name })
  return { ok: true }
})
