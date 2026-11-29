/** The organizations the user is in: where they can create repos. */
export default defineEventHandler(event => {
  const user = requireUser(event)
  return all<{ name: string, role: string }>(
    'SELECT u.name, m.role FROM org_members m JOIN users u ON u.id = m.org_id WHERE m.user_id = ? ORDER BY u.name',
    user.id,
  )
})
