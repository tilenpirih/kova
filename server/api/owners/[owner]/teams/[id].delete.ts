export default defineEventHandler(event => {
  const org = openOwner(event)
  requireOrgOwner(event, org)
  const team = one<{ id: number, name: string }>('SELECT id, name FROM teams WHERE id = ? AND org_id = ?', Number(getRouterParam(event, 'id')), org.id)
  if (team) {
    run('DELETE FROM teams WHERE id = ?', team.id)
    audit(event, 'org.team_deleted', { type: 'org', id: org.id, name: org.name }, { team: team.name })
  }
  return { ok: true }
})
