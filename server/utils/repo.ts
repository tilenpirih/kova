import type { H3Event } from 'h3'
import type { SQLInputValue } from 'node:sqlite'
import type { Access, RepoSummary } from '#shared/types/git'
import type { SessionUser } from '#shared/types/site'
import { randomBytes } from 'node:crypto'
import { renameSync } from 'node:fs'
import { mkdir, rm } from 'node:fs/promises'
import { dirname } from 'node:path'
import { Readable } from 'node:stream'
import { z } from 'zod'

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
  topics: string
  archivedAt: string | null
  stars: number
  /** A pull mirror's source; null for a repo of its own. */
  mirrorUrl: string | null
  mirrorSyncedAt: string | null
  mirrorError: string | null
  /** An admin chose the source: it may be on this network. */
  mirrorInternal: number
  /** The repo it's a fork of; null for one of its own, or once that's deleted. */
  forkId: number | null
  /** New repos can start from its files. */
  template: number
  /** Ways its pull requests may merge, apart by spaces, the preferred one first (mergeMethods); their branches go then. */
  mergeMethods: string
  deleteMerged: number
}

// A line break after the first backtick: Nitro's scan for auto-imports takes what follows a comma on that line for exports.
export const REPO_COLUMNS = `
  r.id, r.owner_id AS ownerId, o.name AS owner, o.kind AS ownerKind, r.name, r.description, r.private,
  r.created_at AS createdAt, r.pushed_at AS pushedAt, r.topics, r.archived_at AS archivedAt,
  r.mirror_url AS mirrorUrl, r.mirror_synced_at AS mirrorSyncedAt, r.mirror_error AS mirrorError, r.mirror_internal AS mirrorInternal, r.fork_id AS forkId, r.template,
  r.merge_methods AS mergeMethods, r.delete_merged AS deleteMerged,
  (SELECT count(*) FROM stars WHERE repo_id = r.id) AS stars`

const RANK: Record<Access, number> = { read: 1, write: 2, maintain: 3, admin: 4 }
export const hasAccess = (access: Access | undefined, need: Access) => !!access && RANK[access] >= RANK[need]

export const repoById = (id: number) => one<RepoRow>(`SELECT ${REPO_COLUMNS} FROM repos r JOIN users o ON o.id = r.owner_id WHERE r.id = ?`, id)

/** The repo at exactly owner/name: for "is this name taken?". Serving one goes through findRepoOrMoved. */
export function findRepo(owner: string, name: string) {
  return one<RepoRow>(`SELECT ${REPO_COLUMNS} FROM repos r JOIN users o ON o.id = r.owner_id WHERE o.name = ? AND r.name = ?`, owner, name)
}

/**
 * The repo at owner/name, or the one that was there before a rename or transfer (migration 43), as GitHub redirects.
 * Its row has its current owner and name; a repo or subgroup made since at the old address wins.
 */
export function findRepoOrMoved(owner: string, name: string) {
  return findRepo(owner, name) ?? one<RepoRow>(
    `SELECT ${REPO_COLUMNS} FROM repo_redirects x JOIN repos r ON r.id = x.repo_id JOIN users o ON o.id = r.owner_id
     WHERE x.owner = ? AND x.name = ? AND NOT EXISTS (SELECT 1 FROM users g WHERE g.name = x.owner || '/' || x.name)`,
    owner,
    name,
  )
}

/** Remembers where a repo was, as it moves to `to`: its old address keeps leading to it, the new one is a repo now. */
export function addRedirect(repoId: number, from: { owner: string, name: string }, to: { owner: string, name: string }) {
  run('DELETE FROM repo_redirects WHERE owner = ? AND name = ?', to.owner, to.name)
  if (from.owner.toLowerCase() !== to.owner.toLowerCase() || from.name.toLowerCase() !== to.name.toLowerCase())
    run('INSERT INTO repo_redirects (owner, name, repo_id) VALUES (?, ?, ?) ON CONFLICT DO UPDATE SET repo_id = excluded.repo_id', from.owner, from.name, repoId)
}

/** A repo's name, as New repository and migrations take it. */
export const repoName = z.string().trim().regex(/^[\w-][\w.-]*$/, { error: () => t('Letters, digits, - _ and . only') }).max(100).refine(n => !n.toLowerCase().endsWith('.git'), { error: () => t('Leave out .git') }).refine(n => !n.toLowerCase().endsWith('.wiki'), { error: () => t('Names ending in .wiki are the wikis\' own') })

/** The owner by this name if the user may make repos there: themselves, an organization they're in, any for admins. */
export function creatableOwner(user: Pick<SessionUser, 'id' | 'isAdmin'>, name: string) {
  const owner = one<{ id: number, name: string, kind: 'user' | 'org' }>(`SELECT u.id, u.name, u.kind FROM users u WHERE u.name = ? AND ${NOT_BOT}`, name)
  if (!owner || !(owner.id === user.id || user.isAdmin || (owner.kind === 'org' && orgRole(owner.id, user.id))))
    throw createError({ statusCode: 403, message: t('You can\'t create repositories for {name}', { name }) })
  return owner
}

/** A folder that couldn't go where one is that no repo here has (left by hand, or put there to be adopted): said so. */
export function folderTaken(error: unknown) {
  return ['ENOTEMPTY', 'EEXIST'].includes((error as NodeJS.ErrnoException).code ?? '')
    ? createError({ statusCode: 409, message: t('There is a folder of that name on the server already') })
    : error
}

/**
 * A new repo: `make` fills a folder (an import may take minutes) beside where it goes, then the folder and its row go in
 * together. Of two at once by the same name, the later one gets a 409 and only its own folder goes. Its id and folder.
 */
export async function makeRepo(user: Pick<SessionUser, 'id' | 'isAdmin'>, owner: { id: number, name: string, kind: 'user' | 'org' }, repo: { name: string, description: string, private: boolean }, make: (dir: string) => Promise<unknown>) {
  const dir = repoDir(useRuntimeConfig().dataDir, owner.name, repo.name)!
  const temp = `${dir}.${randomBytes(6).toString('hex')}.new`
  await mkdir(dirname(dir), { recursive: true })
  try {
    await make(temp)
    const id = transaction(() => {
      if (findRepo(owner.name, repo.name))
        throw createError({ statusCode: 409, message: t('{name}/{name2} exists', { name: owner.name, name2: repo.name }) })
      const id = addRepo(user, owner, repo.name, repo.description, repo.private)
      renameSync(temp, dir)
      return id
    })
    return { id, dir }
  }
  catch (error) {
    await rm(temp, { recursive: true, force: true })
    throw folderTaken(error)
  }
}

/**
 * A push to a repository that isn't there makes it, private, where its person may make one (GitLab's way): nothing to
 * click before `git push https://…/acme/new.git main`. undefined: they may not, or it can't have that name.
 */
export async function makeByPush(event: H3Event | undefined, user: SessionUser | undefined, ownerName: string, name: string) {
  if (!user || user.readOnly || !repoName.safeParse(name).success)
    return
  try {
    const owner = creatableOwner(user, ownerName)
    assertRepoName(owner, name)
    const { id } = await makeRepo(user, owner, { name, description: '', private: true }, gitInit)
    audit(event, 'repo.created', { type: 'repo', id, name: `${owner.name}/${name}` }, { private: true, push: true }, { id: user.id, name: user.name })
  }
  catch (error) {
    // Someone else's push a moment earlier made it: theirs, if they may push there.
    if (!(error as { statusCode?: number }).statusCode)
      throw error
  }
  return findGitRepo(ownerName, name)
}

/** A new repo's row, which its maker watches. Its id. */
function addRepo(user: Pick<SessionUser, 'id' | 'isAdmin'>, owner: { id: number, kind: 'user' | 'org' }, name: string, description: string, isPrivate: boolean) {
  const id = insert('INSERT INTO repos (owner_id, name, description, private) VALUES (?, ?, ?, ?)', owner.id, name, description, isPrivate ? 1 : 0)
  run('INSERT INTO watches (user_id, repo_id) VALUES (?, ?)', user.id, id)
  keepAdmin(user, owner, id)
  return id
}

/** In an organization whose members don't all write (its base role), who made or brought a repo still runs it, as on GitHub. */
export function keepAdmin(user: Pick<SessionUser, 'id' | 'isAdmin'>, owner: { id: number, kind: 'user' | 'org' }, repoId: number) {
  if (owner.kind === 'org' && !user.isAdmin && orgRole(owner.id, user.id) !== 'owner')
    run('INSERT INTO collaborators (repo_id, user_id, role) VALUES (?, ?, \'admin\') ON CONFLICT DO UPDATE SET role = excluded.role', repoId, user.id)
}

/** A user's role in an organization, if they're in it or in one it's a subgroup of: the best of those. */
export function orgRole(orgId: number, userId: number): 'owner' | 'member' | undefined {
  const { owner } = one<{ owner: number | null }>(
    `SELECT max(m.role = 'owner') AS owner FROM org_tree t JOIN org_members m ON m.org_id = t.ancestor_id WHERE t.org_id = ? AND m.user_id = ?`,
    orgId,
    userId,
  )!
  return owner === null ? undefined : owner ? 'owner' : 'member'
}

/**
 * What a user may do in a repo: site admins and the owner (or an organization's owners) everything, an organization's
 * members its base role, collaborators and teams theirs (the highest of them all, migration 26's repo_access), everyone
 * else read if it's public. undefined: they can't see it at all.
 * An archived repo is read for everyone, unless `archive: false` (its settings: unarchive, delete); every repo is for a
 * token that only reads.
 */
export function accessTo(repo: RepoRow, user?: SessionUser, { archive = true } = {}): Access | undefined {
  const access = roleIn(repo, user)
  return access && ((archive && repo.archivedAt) || user?.readOnly) ? 'read' : access
}

/** accessTo for many repos, in one query: a function from a repo to the user's access (an archived one is read-only). */
export function accessToAll(user?: SessionUser) {
  const roles = new Map<number, Access>()
  if (user && !user.isAdmin) {
    for (const { repoId, role } of all<{ repoId: number, role: Access }>('SELECT repo_id AS repoId, role FROM repo_access WHERE user_id = ?', user.id)) {
      if (!hasAccess(roles.get(repoId), role))
        roles.set(repoId, role)
    }
  }
  return (repo: RepoRow): Access | undefined => {
    const access = user?.isAdmin ? 'admin' : roles.get(repo.id) ?? (repo.private ? undefined : 'read')
    return access && (repo.archivedAt || user?.readOnly) ? 'read' : access
  }
}

function roleIn(repo: RepoRow, user?: SessionUser): Access | undefined {
  if (user?.isAdmin)
    return 'admin'
  const roles = user ? all<{ role: Access }>('SELECT role FROM repo_access WHERE repo_id = ? AND user_id = ?', repo.id, user.id) : []
  const best = roles.reduce<Access | undefined>((a, { role }) => hasAccess(a, role) ? a : role, undefined)
  return best ?? (repo.private ? undefined : 'read')
}

/**
 * The repo named by the route's :owner and :repo if the user may `need` it. A private repo they can't see is a 404,
 * as if it didn't exist; one they can see but not change is a 403. An archived one takes no changes at all (readers
 * open issues and comment, so read access isn't enough to stop that), except its settings and `archived: true` calls.
 */
export async function openRepo(event: H3Event, need: Access = 'read', { user = event.context.user, archived = false } = {}) {
  // An old address works too (a renamed repo's API calls, scripts); pages move to the new one ([repo].vue).
  const repo = findRepoOrMoved(getRouterParam(event, 'owner', { decode: true }) ?? '', getRouterParam(event, 'repo', { decode: true }) ?? '')
  const access = repo && accessTo(repo, user, { archive: need !== 'admin' })
  if (!repo || !access)
    throw createError({ statusCode: 404, message: t('Repository not found') })
  const changes = need !== 'admin' && !archived && !['GET', 'HEAD'].includes(event.method)
  if (repo.archivedAt && changes)
    throw createError({ statusCode: 403, message: t('This repository is archived: it\'s read-only') })
  if (!hasAccess(access, need))
    throw createError({ statusCode: 403, message: t('You need {need} access to this repository', { need }) })
  const dir = repoDir(useRuntimeConfig().dataDir, repo.owner, repo.name)!
  return { repo, access, dir, owner: repo.owner, name: repo.name }
}

/** A commit's full SHA from a URL's full or short one, or a 404. */
export async function openCommit(dir: string, sha: string) {
  // Hex only, so it can't be an option or a revision expression.
  const full = /^[0-9a-f]{4,64}$/i.test(sha) && (await git(dir, ['rev-parse', '--verify', '--quiet', `${sha}^{commit}`]).catch(() => '')).trim()
  if (!full)
    throw createError({ statusCode: 404, message: t('Commit not found') })
  return full
}

/** A URL's `<ref>/<path>` resolved, or a 404. The path has no trailing slash. */
export async function openSpec(dir: string, spec: string, inside = '') {
  const at = await resolveSpec(dir, spec || await defaultBranch(dir, await listRefs(dir)) || '')
  // With the path given on its own, the rest of the spec isn't one.
  if (!at || (inside && at.path))
    throw createError({ statusCode: 404, message: t('Branch, tag or commit not found') })
  const path = (at.path || inside).replace(/\/+$/, '')
  // git refuses a path out of the repo anyway, but with an error (a 500): no such file is the answer.
  if (path.split('/').some(part => part === '..' || part === '.'))
    throw createError({ statusCode: 404, message: t('No such file or directory') })
  return { ...at, path }
}

/** What a request is about: ?spec=<ref>/<path>, or ?ref= and ?path= apart; the default branch without either. */
export function openQuerySpec(event: H3Event, dir: string) {
  const { spec, ref, path } = getQuery(event)
  return spec ? openSpec(dir, String(spec)) : openSpec(dir, String(ref ?? ''), String(path ?? '').replace(/^\/+/, ''))
}

/** SQL for the repos a user can see (`r` is repos), with its parameters. */
export function visibleRepos(user?: SessionUser) {
  if (user?.isAdmin)
    return { where: '1', params: [] }
  if (!user)
    return { where: 'r.private = 0', params: [] }
  return { where: '(r.private = 0 OR r.id IN (SELECT repo_id FROM repo_access WHERE user_id = ?))', params: [user.id] }
}

/** SQL for the repos a user can write to (`r` is repos), with its parameters. */
export function writableRepos(user: SessionUser) {
  if (user.isAdmin)
    return { where: '1', params: [] }
  return { where: `r.id IN (SELECT repo_id FROM repo_access WHERE user_id = ? AND role != 'read')`, params: [user.id] }
}

const REPO_ORDERS: Record<string, string> = { updated: 'coalesce(r.pushed_at, r.created_at) DESC', stars: 'stars DESC, coalesce(r.pushed_at, r.created_at) DESC', name: 'o.name, r.name' }

/**
 * Repos the user can see, `limit` at a time (?page=, from 1), last pushed first or by ?sort=stars|name. ?owner= only
 * one user's or organization's (&subgroups and those of the subgroups below it), ?writable those they can push to,
 * ?mine those they have a role in (theirs, their organizations', shared with them), ?q= words that all appear in the
 * name, description or topics.
 */
export function findRepos(user: SessionUser | undefined, query: Record<string, unknown>, limit: number) {
  const visible = visibleRepos(user)
  const where = [visible.where]
  const params: SQLInputValue[] = [...visible.params]
  const and = (sql: string, ...values: SQLInputValue[]) => {
    where.push(sql)
    params.push(...values)
  }
  const on = (key: string) => query[key] !== undefined && query[key] !== 'false'
  if (query.owner)
    on('subgroups') ? and(OWNED_BY, String(query.owner), String(query.owner)) : and('o.name = ?', String(query.owner))
  if (on('writable') && user) {
    const writable = writableRepos(user)
    and(writable.where, ...writable.params)
  }
  if (on('mine') && user)
    and('r.id IN (SELECT repo_id FROM repo_access WHERE user_id = ?)', user.id)
  if (on('template'))
    and('r.template = 1')
  const [found, words] = holdsWords(`o.name || '/' || r.name || ' ' || r.description || ' ' || r.topics`, query.q)
  and(found, ...words)
  const from = `FROM repos r JOIN users o ON o.id = r.owner_id WHERE ${where.join(' AND ')}`
  const page = whole(query.page, 1)
  const rows = all<RepoRow>(`SELECT ${REPO_COLUMNS} ${from} ORDER BY ${named(REPO_ORDERS, query.sort, 'updated')} LIMIT ${limit} OFFSET ${(page - 1) * limit}`, ...params)
  return { repos: rows.map(toSummary), count: () => one<{ n: number }>(`SELECT count(*) AS n ${from}`, ...params)!.n }
}

/** The newest commit date on any branch, for repos that came from disk or a push. */
export async function lastCommitDate(dir: string) {
  return (await git(dir, ['for-each-ref', '--count=1', '--sort=-committerdate', '--format=%(committerdate:iso-strict)', 'refs/heads']).catch(() => '')).trim() || null
}

export const topicList = (topics: string) => topics.split(' ').filter(Boolean)

export function toSummary(r: RepoRow): RepoSummary {
  return {
    owner: r.owner,
    name: r.name,
    description: r.description,
    private: !!r.private,
    updatedAt: r.pushedAt ?? r.createdAt,
    topics: topicList(r.topics),
    stars: r.stars,
    archived: !!r.archivedAt,
  }
}

/** A file's bytes at a commit (raw, the wiki's files): an LFS pointer's object instead when this server has it; `?download` saves it. */
export async function sendBlob(event: H3Event, dir: string, commit: string, path: string) {
  const entry = path ? await treeEntry(dir, commit, path) : undefined
  if (entry?.type !== 'blob')
    throw createError({ statusCode: 404, message: t('No such file') })
  const name = path.split('/').pop()!
  const lfs = entry.size <= LFS_POINTER_MAX ? await lfsObjectFor(dir, await gitRaw(dir, ['cat-file', 'blob', entry.sha])) : undefined
  const type = mediaType(path)
  setHeaders(event, {
    // Anything but a picture, a video, a sound or a PDF as text: a repo's HTML never renders as a page of this site.
    'Content-Type': type ?? 'text/plain; charset=utf-8',
    // Nor does an SVG opened on its own run scripts here. A browser's PDF viewer, apart from the page, won't start in one.
    ...(type !== 'application/pdf' && { 'Content-Security-Policy': 'sandbox' }),
    'X-Content-Type-Options': 'nosniff',
    ...(getQuery(event).download !== undefined && { 'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(name)}` }),
  })
  if (lfs)
    return sendFile(event, lfs.file, `${entry.sha}-lfs`)
  return sendRanged(event, entry.size, entry.sha, range => {
    const blob = gitStream(dir, ['cat-file', 'blob', entry.sha])
    return range ? Readable.from(partOf(blob, range)) : blob
  })
}
