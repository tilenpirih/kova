/**
 * A user's or organization's profile. An organization's members too (and, in a subgroup, those it has from the
 * organizations it's in), the subgroups in it, and the organizations it's in, top first.
 */
export default defineEventHandler(event => {
  const owner = openOwner(event)
  const user = event.context.user
  const org = owner.kind === 'org'
  interface Member { name: string, fullName: string, role: 'owner' | 'member', from: string }
  const everyone = org
    ? all<Member>(
        `SELECT u.name, u.full_name AS fullName, m.role, o.name AS "from" FROM org_tree t JOIN org_members m ON m.org_id = t.ancestor_id
         JOIN users u ON u.id = m.user_id JOIN users o ON o.id = m.org_id WHERE t.org_id = ? ORDER BY m.role DESC, u.name`,
        owner.id,
      )
    : []
  const members = everyone.filter(m => m.from === owner.name)
  const visible = visibleRepos(user)
  const subgroups = org
    ? all<{ name: string, fullName: string, description: string, repos: number, subgroups: number }>(
        `SELECT s.name, s.full_name AS fullName, s.description,
           (SELECT count(*) FROM repos r WHERE ${visible.where} AND r.owner_id IN (SELECT org_id FROM org_tree WHERE ancestor_id = s.id)) AS repos,
           (SELECT count(*) FROM users c WHERE c.parent_id = s.id) AS subgroups
         FROM users s WHERE s.parent_id = ? ORDER BY s.name`,
        ...visible.params,
        owner.id,
      )
    : []
  const parents = org
    ? all<{ name: string, fullName: string }>(
        `SELECT a.name, a.full_name AS fullName FROM org_tree t JOIN users a ON a.id = t.ancestor_id WHERE t.org_id = ? AND a.id != ? ORDER BY length(a.name)`,
        owner.id,
        owner.id,
      )
    : []
  const role = user && org ? orgRole(owner.id, user.id) : undefined
  const seeSnippets = visibleSnippets(user)
  const snippets = one<{ n: number }>(`SELECT count(*) AS n FROM snippets s WHERE s.owner_id = ? AND ${seeSnippets.where}`, owner.id, ...seeSnippets.params)!.n
  // Pinned repos, those the viewer can see.
  const pins = all<RepoRow>(
    `SELECT ${REPO_COLUMNS} FROM pins p JOIN repos r ON r.id = p.repo_id JOIN users o ON o.id = r.owner_id
     WHERE p.owner_id = ? AND ${visible.where} ORDER BY p.position`,
    owner.id,
    ...visible.params,
  ).map(toSummary)
  return {
    ...owner,
    members,
    // Members of the organizations it's in, who aren't members here themselves; a member's best role shows once.
    inherited: everyone.filter((m, i) => m.from !== owner.name && !members.some(d => d.name === m.name) && everyone.findIndex(e => e.name === m.name) === i),
    subgroups,
    parents,
    pins,
    snippets,
    // Can pin repos to it: themselves, or the organization's owners.
    canPin: !!user && (user.id === owner.id || user.isAdmin || role === 'owner'),
    // Can create repos here / manage members, subgroups and settings.
    canCreate: !!user && (user.id === owner.id || user.isAdmin || !!role),
    canManage: !!user && org && (user.isAdmin || role === 'owner'),
  }
})
