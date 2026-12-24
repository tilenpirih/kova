defineRouteMeta({
  openAPI: {
    tags: [
      'CI',
    ],
    summary: 'Add or replace a CI secret or variable for every repo of an organization',
  },
})

/** Adds or replaces a secret or variable for the workflows of every repo in the organization and its subgroups. */
export default defineEventHandler(async event => {
  const org = openOwner(event)
  requireOrgOwner(event, org)
  const input = await readValidatedBody(event, secretBody.parse)
  saveSecret('org', org.id, input)
  audit(event, input.secret ? 'org.secret_set' : 'org.variable_set', { type: 'org', id: org.id, name: org.name }, { name: input.name })
  return { name: input.name }
})
