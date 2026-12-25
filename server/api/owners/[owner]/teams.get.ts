import type { Access } from '#shared/types/git'

/**
 * An organization's teams, with their people and repos (a subgroup's by their path in it: platform/api), and the base
 * role every member has; for its members, and those of the organizations it's in.
 */
export default defineEventHandler(event => {
  const org = openOwner(event)
  const user = requireUser(event)
  if (org.kind !== 'org' || (!user.isAdmin && !orgRole(org.id, user.id)))
    throw createError({ statusCode: 404, message: t('No teams to see here') })
  const teams = all<{ id: number, name: string, description: string, role: Access, allRepos: number }>(
    'SELECT id, name, description, role, all_repos AS allRepos FROM teams WHERE org_id = ? ORDER BY name',
    org.id,
  )
  const members = all<{ teamId: number, name: string }>(
    'SELECT tm.team_id AS teamId, u.name FROM team_members tm JOIN users u ON u.id = tm.user_id JOIN teams t ON t.id = tm.team_id WHERE t.org_id = ? ORDER BY u.name',
    org.id,
  )
  const repos = all<{ teamId: number, owner: string, name: string }>(
    'SELECT tr.team_id AS teamId, o.name AS owner, r.name FROM team_repos tr JOIN repos r ON r.id = tr.repo_id JOIN users o ON o.id = r.owner_id JOIN teams t ON t.id = tr.team_id WHERE t.org_id = ? ORDER BY o.name, r.name',
    org.id,
  )
  const people = Map.groupBy(members, m => m.teamId)
  const theirs = Map.groupBy(repos, r => r.teamId)
  return {
    baseRole: one<{ baseRole: 'none' | 'read' | 'write' }>('SELECT base_role AS baseRole FROM users WHERE id = ?', org.id)!.baseRole,
    teams: teams.map(t => ({
      ...t,
      allRepos: !!t.allRepos,
      members: (people.get(t.id) ?? []).map(m => m.name),
      repos: (theirs.get(t.id) ?? []).map(r => `${r.owner}/${r.name}`.slice(org.name.length + 1)),
    })),
  }
})
