export default defineEventHandler(event => {
  const org = openOwner(event)
  requireOrgOwner(event, org)
  run('DELETE FROM teams WHERE id = ? AND org_id = ?', Number(getRouterParam(event, 'id')), org.id)
  return { ok: true }
})
