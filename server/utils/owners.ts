import type { H3Event } from 'h3'
import { mkdir, rename, rmdir, stat } from 'node:fs/promises'
import { dirname, join } from 'node:path'

export interface OwnerRow { id: number, kind: 'user' | 'org', name: string, fullName: string, description: string, createdAt: string, parentId: number | null }

const OWNER_COLUMNS = 'id, kind, name, full_name AS fullName, description, created_at AS createdAt, parent_id AS parentId'

export const findOwner = (name: string) => one<OwnerRow>(`SELECT ${OWNER_COLUMNS} FROM users WHERE name = ?`, name)

/** The user or organization named by the route's :owner (a subgroup's whole path, `acme%2Fplatform`), or a 404. */
export function openOwner(event: H3Event) {
  const owner = findOwner(getRouterParam(event, 'owner', { decode: true }) ?? '')
  if (!owner)
    throw createError({ statusCode: 404, message: t('No such user or organization') })
  return owner
}

/** Throws unless the signed-in user may manage the organization: its owners (or those of one it's in) and site admins. */
export function requireOrgOwner(event: H3Event, org: OwnerRow) {
  const user = requireUser(event)
  if (org.kind !== 'org' || (!user.isAdmin && orgRole(org.id, user.id) !== 'owner'))
    throw createError({ statusCode: 403, message: t('Only the organization\'s owners can do this') })
  return user
}

/**
 * The longest of these names that is an organization's (server/plugins/groups.ts), or was one: a renamed subgroup's
 * old name still reads as one, so its repos' old addresses reach their redirects.
 */
export function longestGroup(names: string[]) {
  const marks = names.map(() => '?').join(',')
  return one<{ name: string }>(
    `SELECT name FROM (SELECT name FROM users WHERE kind = 'org' AND name IN (${marks})
     UNION SELECT owner FROM repo_redirects WHERE owner IN (${marks})) ORDER BY length(name) DESC LIMIT 1`,
    ...names,
    ...names,
  )?.name
}

/** SQL: the repo `r` is the owner's (?) or in a subgroup below it (? again). */
export const OWNED_BY = `(r.owner_id IN (SELECT id FROM users WHERE name = ? UNION SELECT g.org_id FROM org_tree g JOIN users a ON a.id = g.ancestor_id WHERE a.name = ?))`

/**
 * Throws unless a repo may take this name under this owner: below the top level not one of the repo's own words, and
 * never a subgroup's name there (`acme/platform` is one or the other).
 */
export function assertRepoName(owner: Pick<OwnerRow, 'name'>, name: string) {
  if (owner.name.includes('/') && reservedInGroup(name))
    throw createError({ statusCode: 400, message: t('"{name}" is a word of the repo\'s pages: in a subgroup, pick another name', { name }) })
  if (one('SELECT 1 FROM users WHERE name = ?', `${owner.name}/${name}`))
    throw createError({ statusCode: 409, message: t('{name}/{name2} is a subgroup', { name: owner.name, name2: name }) })
}

const SEGMENT = /^[\w-][\w.-]*$/

/** Throws unless `name` can be a subgroup's in `parent` (`id`: the subgroup that's being renamed, which may keep it). */
export function assertGroupName(parent: Pick<OwnerRow, 'name'>, name: string, id?: number) {
  if (!SEGMENT.test(name) || name.length > 39)
    throw createError({ statusCode: 400, message: t('A name: letters, digits, - _ and . only, 39 at most') })
  if (reservedInGroup(name) || name.toLowerCase().endsWith('.git'))
    throw createError({ statusCode: 400, message: t('"{name}" is reserved', { name }) })
  if (findRepo(parent.name, name))
    throw createError({ statusCode: 409, message: t('{name}/{name2} is a repository', { name: parent.name, name2: name }) })
  const taken = one<{ id: number }>('SELECT id FROM users WHERE name = ?', `${parent.name}/${name}`)
  if (taken && taken.id !== id)
    throw createError({ statusCode: 409, message: t('{name}/{name2} exists', { name: parent.name, name2: name }) })
}

/**
 * After a group moved: teams of an organization it's no longer in don't come along to its repos, nor people it had from
 * there to its own teams. (Migration 78 did it for those that moved before.)
 */
function leftBehind(orgId: number) {
  run(
    `DELETE FROM team_repos AS x WHERE repo_id IN (SELECT r.id FROM repos r JOIN org_tree g ON g.org_id = r.owner_id WHERE g.ancestor_id = ?)
       AND NOT EXISTS (SELECT 1 FROM teams t JOIN org_tree a ON a.ancestor_id = t.org_id JOIN repos r ON r.owner_id = a.org_id WHERE t.id = x.team_id AND r.id = x.repo_id)`,
    orgId,
  )
  run(
    `DELETE FROM team_members AS x WHERE team_id IN (SELECT t.id FROM teams t JOIN org_tree g ON g.org_id = t.org_id WHERE g.ancestor_id = ?)
       AND NOT EXISTS (SELECT 1 FROM teams t JOIN org_tree a ON a.org_id = t.org_id JOIN org_members m ON m.org_id = a.ancestor_id WHERE t.id = x.team_id AND m.user_id = x.user_id)`,
    orgId,
  )
}

/**
 * Renames an organization or moves it into another (`parent`), with every subgroup below it: their names and their
 * repos' folder (repos/<name>, which holds the subgroups' folders too). Their repos' old addresses redirect; the
 * organizations' own pages don't (GitHub's way). ponytail: add owner redirects if renamed groups' links matter.
 */
export async function moveGroup(root: string, org: OwnerRow, parent: OwnerRow | null, name: string) {
  const to = parent ? `${parent.name}/${name}` : name
  if (to === org.name)
    return to
  if (parent && (parent.id === org.id || parent.name.startsWith(`${org.name}/`)))
    throw createError({ statusCode: 400, message: t('An organization can\'t go inside itself') })
  if (parent)
    assertGroupName(parent, name, org.id)
  else if (to.toLowerCase() !== org.name.toLowerCase())
    assertFreeName(to)
  const from = join(root, 'repos', org.name)
  const target = join(root, 'repos', to)
  const moves = await stat(from).then(s => s.isDirectory(), () => false)
  if (moves) {
    await mkdir(dirname(target), { recursive: true })
    await rename(from, target).catch(error => {
      throw folderTaken(error)
    })
  }
  try {
    transaction(() => {
      // Before the names change: each repo below keeps its address as it was.
      run(
        `INSERT INTO repo_redirects (owner, name, repo_id) SELECT o.name, r.name, r.id FROM repos r JOIN users o ON o.id = r.owner_id
         WHERE r.owner_id IN (SELECT org_id FROM org_tree WHERE ancestor_id = ?) ON CONFLICT DO UPDATE SET repo_id = excluded.repo_id`,
        org.id,
      )
      run('UPDATE users SET name = ? || substr(name, ?) WHERE id IN (SELECT org_id FROM org_tree WHERE ancestor_id = ?)', to, org.name.length + 1, org.id)
      run('UPDATE users SET parent_id = ? WHERE id = ?', parent?.id ?? null, org.id)
      leftBehind(org.id)
    })
  }
  catch (error) {
    if (moves)
      await rename(target, from)
    throw error
  }
  return to
}

/** Deletes an organization with nothing in it: no repos, no subgroups. Its members and teams go with it. */
export async function deleteGroup(root: string, org: OwnerRow) {
  if (one('SELECT 1 FROM repos WHERE owner_id = ? UNION ALL SELECT 1 FROM users WHERE parent_id = ?', org.id, org.id))
    throw createError({ statusCode: 400, message: t('Move or delete its repositories and subgroups first') })
  run('DELETE FROM users WHERE id = ?', org.id)
  // Its folder, if a repo was ever in it; empty by now.
  await rmdir(join(root, 'repos', org.name)).catch(() => {})
}
