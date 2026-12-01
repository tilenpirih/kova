/** Deletes an organization or subgroup with no repos or subgroups left in it. For its owners. */
export default defineEventHandler(async event => {
  const org = openOwner(event)
  requireOrgOwner(event, org)
  await deleteGroup(useRuntimeConfig(event).dataDir, org)
  return { ok: true }
})
