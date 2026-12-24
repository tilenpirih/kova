import { z } from 'zod'

const body = z.object({
  id: z.number().int().optional(),
  name: z.string().trim().min(1).max(100),
  description: z.string().trim().max(500).default(''),
  role: z.enum(['read', 'write', 'maintain', 'admin']),
  allRepos: z.boolean(),
  /**
   * The organization's members in it (theirs, or those of an organization it's in), and unless allRepos its repos (a
   * subgroup's by their path in it: platform/api): the whole list, as it should be.
   */
  members: z.array(z.string()).max(1000),
  repos: z.array(z.string()).max(1000),
})

/** Makes a team, or (with id) changes one: its name, role, people and repos at once. For the organization's owners. */
export default defineEventHandler(async event => {
  const org = openOwner(event)
  requireOrgOwner(event, org)
  const input = await readValidatedBody(event, body.parse)
  if (input.id && !one('SELECT 1 FROM teams WHERE id = ? AND org_id = ?', input.id, org.id))
    throw createError({ statusCode: 404, message: t('No such team') })
  // Only people in the organization, only its own repos and its subgroups': anything else in the lists is ignored.
  const members = input.members.length
    ? all<{ id: number }>(
        `SELECT DISTINCT m.user_id AS id FROM org_tree t JOIN org_members m ON m.org_id = t.ancestor_id JOIN users u ON u.id = m.user_id
         WHERE t.org_id = ? AND u.name IN (${input.members.map(() => '?').join(',')})`,
        org.id,
        ...input.members,
      )
    : []
  const repos = input.repos.length && !input.allRepos
    ? all<{ id: number }>(
        `SELECT r.id FROM repos r JOIN users o ON o.id = r.owner_id
         WHERE r.owner_id IN (SELECT org_id FROM org_tree WHERE ancestor_id = ?) AND o.name || '/' || r.name IN (${input.repos.map(() => '?').join(',')})`,
        org.id,
        ...input.repos.map(path => `${org.name}/${path}`),
      )
    : []
  const id = transaction(() => {
    const clash = one<{ id: number }>('SELECT id FROM teams WHERE org_id = ? AND name = ?', org.id, input.name)
    if (clash && clash.id !== input.id)
      throw createError({ statusCode: 409, message: t('There is a team {name} already', { name: input.name }) })
    const id = input.id ?? insert('INSERT INTO teams (org_id, name) VALUES (?, ?)', org.id, input.name)
    run('UPDATE teams SET name = ?, description = ?, role = ?, all_repos = ? WHERE id = ?', input.name, input.description, input.role, Number(input.allRepos), id)
    run('DELETE FROM team_members WHERE team_id = ?', id)
    run('DELETE FROM team_repos WHERE team_id = ?', id)
    for (const m of members)
      run('INSERT INTO team_members (team_id, user_id) VALUES (?, ?)', id, m.id)
    for (const r of repos)
      run('INSERT INTO team_repos (team_id, repo_id) VALUES (?, ?)', id, r.id)
    return id
  })
  audit(event, input.id ? 'org.team_changed' : 'org.team_created', { type: 'org', id: org.id, name: org.name }, { team: input.name, role: input.role })
  return { id }
})
