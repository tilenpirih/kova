/** Takes a user out of the organization; its last owner stays (in a subgroup, its parent's owners are there too). */
export default defineEventHandler(event => {
  const org = openOwner(event)
  requireOrgOwner(event, org)
  const member = one<{ id: number }>(
    'SELECT u.id FROM org_members m JOIN users u ON u.id = m.user_id WHERE m.org_id = ? AND u.name = ?',
    org.id,
    getRouterParam(event, 'name') ?? '',
  )
  if (!member)
    throw createError({ statusCode: 404, message: t('Not a member') })
  transaction(() => {
    run('DELETE FROM org_members WHERE org_id = ? AND user_id = ?', org.id, member.id)
    // Asked after the delete, in the transaction: two owners leaving at the same moment would each see the other.
    if (!org.parentId && !one(`SELECT 1 FROM org_members WHERE org_id = ? AND role = 'owner'`, org.id))
      throw createError({ statusCode: 400, message: t('An organization needs an owner: make someone else owner first') })
    // Its teams, and its subgroups', gave access without asking whether someone is still in it: off those where they no
    // longer are (a subgroup may have them as its own member).
    run(
      `DELETE FROM team_members WHERE user_id = ? AND team_id IN (
         SELECT t.id FROM teams t JOIN org_tree g ON g.org_id = t.org_id WHERE g.ancestor_id = ?
           AND NOT EXISTS (SELECT 1 FROM org_tree a JOIN org_members m ON m.org_id = a.ancestor_id WHERE a.org_id = t.org_id AND m.user_id = ?))`,
      member.id,
      org.id,
      member.id,
    )
  })
  audit(event, 'org.member', { type: 'org', id: org.id, name: org.name }, { name: getRouterParam(event, 'name'), role: null })
  return { ok: true }
})
