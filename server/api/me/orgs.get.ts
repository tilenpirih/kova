/** The organizations the user is in, and the subgroups of those: where they can create repos. Their best role in each. */
export default defineEventHandler(event => {
  const user = requireUser(event)
  return all<{ name: string, role: string }>(
    `SELECT u.name, CASE max(m.role = 'owner') WHEN 1 THEN 'owner' ELSE 'member' END AS role
     FROM org_members m JOIN org_tree t ON t.ancestor_id = m.org_id JOIN users u ON u.id = t.org_id
     WHERE m.user_id = ? GROUP BY u.id ORDER BY u.name`,
    user.id,
  )
})
