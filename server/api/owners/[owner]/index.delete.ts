/** Deletes an organization or subgroup with no repos or subgroups left in it. For its owners. */
export default defineEventHandler(async event => {
  const org = openOwner(event)
  requireOrgOwner(event, org)
  await deleteGroup(useRuntimeConfig().dataDir, org)
  audit(event, 'org.deleted', { type: 'org', id: org.id, name: org.name })
  return { ok: true }
})
