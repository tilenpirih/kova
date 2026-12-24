defineRouteMeta({
  openAPI: {
    tags: [
      'CI',
    ],
    summary: 'List an organization\'s CI secrets (names only) and variables',
  },
})

/** The organization's CI secrets (names only) and variables, for its owners. */
export default defineEventHandler(event => {
  const org = openOwner(event)
  requireOrgOwner(event, org)
  return listSecrets('org', org.id)
})
