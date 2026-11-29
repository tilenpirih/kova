import type { H3Event } from 'h3'
import type { Access } from '#shared/types/git'
import type { SessionUser } from '#shared/types/site'

export interface RepoRow {
  id: number
  ownerId: number
  owner: string
  ownerKind: 'user' | 'org'
  name: string
  description: string
  private: number
  createdAt: string
  pushedAt: string | null
}

export const REPO_COLUMNS = `r.id, r.owner_id AS ownerId, o.name AS owner, o.kind AS ownerKind, r.name, r.description, r.private,
  r.created_at AS createdAt, r.pushed_at AS pushedAt`

const RANK: Record<Access, number> = { read: 1, write: 2, admin: 3 }

export function findRepo(owner: string, name: string) {
  return one<RepoRow>(`SELECT ${REPO_COLUMNS} FROM repos r JOIN users o ON o.id = r.owner_id WHERE o.name = ? AND r.name = ?`, owner, name)
}

/** The role of a user in an organization, if they're in it. */
export function orgRole(orgId: number, userId: number) {
  return one<{ role: 'owner' | 'member' }>('SELECT role FROM org_members WHERE org_id = ? AND user_id = ?', orgId, userId)?.role
}

/**
 * What a user may do in a repo: site admins and the owner (or an organization's owners) everything, an organization's
 * members write, collaborators their role, everyone else read if it's public. undefined: they can't see it at all.
 */
export function accessTo(repo: RepoRow, user?: SessionUser): Access | undefined {
  if (user) {
    if (user.isAdmin || user.id === repo.ownerId)
      return 'admin'
    const role = repo.ownerKind === 'org' ? orgRole(repo.ownerId, user.id) : undefined
    if (role)
      return role === 'owner' ? 'admin' : 'write'
    const collaborator = one<{ role: Access }>('SELECT role FROM collaborators WHERE repo_id = ? AND user_id = ?', repo.id, user.id)?.role
    if (collaborator)
      return collaborator
  }
  return repo.private ? undefined : 'read'
}

export const hasAccess = (access: Access | undefined, need: Access) => !!access && RANK[access] >= RANK[need]

/**
 * The repo named by the route's :owner and :repo if the user may `need` it. A private repo they can't see is a 404,
 * as if it didn't exist; one they can see but not change is a 403.
 */
export async function openRepo(event: H3Event, need: Access = 'read', user = event.context.user) {
  const repo = findRepo(getRouterParam(event, 'owner') ?? '', getRouterParam(event, 'repo') ?? '')
  const access = repo && accessTo(repo, user)
  if (!repo || !access)
    throw createError({ statusCode: 404, statusMessage: 'Repository not found' })
  if (!hasAccess(access, need))
    throw createError({ statusCode: 403, statusMessage: `You need ${need} access to this repository` })
  const dir = repoDir(useRuntimeConfig(event).dataDir, repo.owner, repo.name)!
  return { repo, access, dir, owner: repo.owner, name: repo.name }
}

/** A commit's full SHA from a URL's full or short one, or a 404. */
export async function openCommit(dir: string, sha: string) {
  // Hex only, so it can't be an option or a revision expression.
  const full = /^[0-9a-f]{4,64}$/i.test(sha) && (await git(dir, ['rev-parse', '--verify', '--quiet', `${sha}^{commit}`]).catch(() => '')).trim()
  if (!full)
    throw createError({ statusCode: 404, statusMessage: 'Commit not found' })
  return full
}

/** A URL's `<ref>/<path>` resolved, or a 404. The path has no trailing slash. */
export async function openSpec(dir: string, spec: string) {
  const at = await resolveSpec(dir, spec)
  if (!at)
    throw createError({ statusCode: 404, statusMessage: 'Branch, tag or commit not found' })
  const path = at.path.replace(/\/+$/, '')
  // git refuses a path out of the repo anyway, but with an error (a 500): no such file is the answer.
  if (path.split('/').some(part => part === '..' || part === '.'))
    throw createError({ statusCode: 404, statusMessage: 'No such file or directory' })
  return { ...at, path }
}

/** SQL for the repos a user can see (`r` is repos), with its parameters. */
export function visibleRepos(user?: SessionUser) {
  if (user?.isAdmin)
    return { where: '1', params: [] }
  if (!user)
    return { where: 'r.private = 0', params: [] }
  return {
    where: `(r.private = 0 OR r.owner_id = ? OR r.owner_id IN (SELECT org_id FROM org_members WHERE user_id = ?)
      OR r.id IN (SELECT repo_id FROM collaborators WHERE user_id = ?))`,
    params: [user.id, user.id, user.id],
  }
}

/** The newest commit date on any branch, for repos that came from disk or a push. */
export async function lastCommitDate(dir: string) {
  return (await git(dir, ['for-each-ref', '--count=1', '--sort=-committerdate', '--format=%(committerdate:iso-strict)', 'refs/heads']).catch(() => '')).trim() || null
}
