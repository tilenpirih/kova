/** Takes a user out of the organization; its last owner stays. */
export default defineEventHandler(event => {
  const org = openOwner(event)
  requireOrgOwner(event, org)
  const member = one<{ id: number, role: string }>(
    'SELECT u.id, m.role FROM org_members m JOIN users u ON u.id = m.user_id WHERE m.org_id = ? AND u.name = ?',
    org.id,
    getRouterParam(event, 'name') ?? '',
  )
  if (!member)
    throw createError({ statusCode: 404, statusMessage: 'Not a member' })
  const owners = one<{ n: number }>(`SELECT count(*) AS n FROM org_members WHERE org_id = ? AND role = 'owner'`, org.id)!.n
  if (member.role === 'owner' && owners === 1)
    throw createError({ statusCode: 400, statusMessage: 'An organization needs an owner: make someone else owner first' })
  transaction(() => {
    run('DELETE FROM org_members WHERE org_id = ? AND user_id = ?', org.id, member.id)
    // Its teams gave access without asking whether someone is still in it.
    run('DELETE FROM team_members WHERE user_id = ? AND team_id IN (SELECT id FROM teams WHERE org_id = ?)', member.id, org.id)
  })
  return { ok: true }
})
