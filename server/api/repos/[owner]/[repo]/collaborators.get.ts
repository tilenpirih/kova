/** The people given a role in this repo of their own (beyond its owner and organization). */
export default defineEventHandler(async event => {
  const { repo } = await openRepo(event, 'admin')
  return all<{ name: string, fullName: string, role: 'read' | 'write' | 'admin' }>(
    `SELECT u.name, u.full_name AS fullName, c.role FROM collaborators c JOIN users u ON u.id = c.user_id WHERE c.repo_id = ? ORDER BY u.name`,
    repo.id,
  )
})
