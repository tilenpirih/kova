/** A user's or organization's profile; an organization's members too. */
export default defineEventHandler(event => {
  const owner = openOwner(event)
  const user = event.context.user
  const members = owner.kind === 'org'
    ? all<{ name: string, fullName: string, role: 'owner' | 'member' }>(
        `SELECT u.name, u.full_name AS fullName, m.role FROM org_members m JOIN users u ON u.id = m.user_id WHERE m.org_id = ? ORDER BY m.role DESC, u.name`,
        owner.id,
      )
    : []
  const myRole = user ? members.find(m => m.name === user.name)?.role : undefined
  return {
    ...owner,
    members,
    // Can create repos here / manage members.
    canCreate: !!user && (user.id === owner.id || user.isAdmin || !!myRole),
    canManage: !!user && owner.kind === 'org' && (user.isAdmin || myRole === 'owner'),
  }
})
