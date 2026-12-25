import type { H3Event } from 'h3'
import type { SessionUser } from '#shared/types/site'
import type { PushedRef } from './pulls'
import type { RepoRow } from './repo'
import { existsSync } from 'node:fs'
import { readdir } from 'node:fs/promises'
import { basename, join } from 'node:path'

// Forks (migration 49): someone's own copy of a repo, to change without write access and offer back as a pull request.
// A fork is a local clone (git.ts cloneLocal), its objects hardlinked: no room taken until it moves on, and either one
// can be deleted. A pull request from a fork keeps the fork's branch in the upstream's refs/pull/<n>/head, brought over
// when it's opened, whenever that branch moves (forkMoved, from refMoved) and when it's looked at (syncForkPull).

const dataDir = () => useRuntimeConfig().dataDir

/** `upstream`'s fork owned by `owner`, if there is one (an owner has one fork of a repo at most). */
function forkOf(upstreamId: number, owner: string) {
  return one<RepoRow>(`SELECT ${REPO_COLUMNS} FROM repos r JOIN users o ON o.id = r.owner_id WHERE r.fork_id = ? AND o.name = ? ORDER BY r.id LIMIT 1`, upstreamId, owner)
}

/** The forks of a repo that someone can see, oldest first. */
export function listForks(repo: RepoRow, user?: SessionUser) {
  const visible = visibleRepos(user)
  return all<RepoRow>(`SELECT ${REPO_COLUMNS} FROM repos r JOIN users o ON o.id = r.owner_id WHERE r.fork_id = ? AND ${visible.where} ORDER BY r.id`, repo.id, ...visible.params)
}

/** How many forks of a repo someone can see. */
export function forkCount(repoId: number, user?: SessionUser) {
  const visible = visibleRepos(user)
  return one<{ n: number }>(`SELECT count(*) AS n FROM repos r WHERE r.fork_id = ? AND ${visible.where}`, repoId, ...visible.params)!.n
}

/** Git LFS objects go with a fork, hardlinked as git's own. */
export async function linkLfs(from: string, to: string) {
  const files = await readdir(join(from, 'lfs', 'objects'), { recursive: true }).catch(() => [])
  for (const oid of files.map(f => basename(f)).filter(f => LFS_OID.test(f)))
    await linkLfsObject(from, to, oid)
}

/**
 * Copies `upstream` (at `upDir`) to `owner`, named `name`, as theirs: its branches, tags, LFS objects, description and
 * topics; private if it is. One fork per owner, as on GitHub: if they have one already, that's the answer.
 */
export async function forkRepo(event: H3Event, user: SessionUser, upstream: RepoRow, upDir: string, ownerName: string, name: string) {
  const owner = creatableOwner(user, ownerName)
  const existing = forkOf(upstream.id, owner.name)
  if (existing)
    return { owner: existing.owner, name: existing.name, existing: true }
  if (findRepo(owner.name, name))
    throw createError({ statusCode: 409, message: t('{name}/{name2} exists', { name: owner.name, name2: name }) })
  assertRepoName(owner, name)
  const { id } = await makeRepo(user, owner, { name, description: upstream.description, private: !!upstream.private }, async dir => {
    await cloneLocal(upDir, dir)
    await linkLfs(upDir, dir)
  })
  run('UPDATE repos SET fork_id = ?, topics = ?, pushed_at = ? WHERE id = ?', upstream.id, upstream.topics, now(), id)
  audit(event, 'repo.created', { type: 'repo', id, name: `${owner.name}/${name}` }, { private: !!upstream.private, fork: `${upstream.owner}/${upstream.name}` })
  // ponytail: its scheduled workflows start with its first push to the default branch (refMoved), as GitHub keeps a
  // fork's schedules off until someone asks for them.
  return { owner: owner.name, name, existing: false }
}

const hasCommit = (dir: string, sha: string) => git(dir, ['cat-file', '-e', `${sha}^{commit}`]).then(() => true, () => false)

/**
 * A pull request's head as the compare page and the API name it: `branch`, or `owner:branch` for a fork's (git takes
 * no colon in a branch's name). Its branch and commit, and the fork it's on, its commits brought into `dir` to compare
 * and merge. A 404 for a fork the user can't see or a branch that isn't there.
 */
export async function openHead(event: H3Event, repo: RepoRow, dir: string, spec: string) {
  const colon = spec.indexOf(':')
  if (colon < 0)
    return { ...await openBranch(dir, spec), fork: null }
  const owner = spec.slice(0, colon)
  const fork = forkOf(repo.id, owner)
  if (!fork || !accessTo(fork, event.context.user))
    throw createError({ statusCode: 404, message: t('{owner} has no fork of this repository', { owner }) })
  const forkDir = repoDir(dataDir(), fork.owner, fork.name)!
  const branch = await openBranch(forkDir, spec.slice(colon + 1))
  if (!await hasCommit(dir, branch.commit))
    await fetchLocal(dir, forkDir, branch.name)
  return { ...branch, fork }
}

/** One side of a comparison: a branch (`owner:branch` in a fork), else a tag or a commit; `branch` says which. */
export async function openSide(event: H3Event, repo: RepoRow, dir: string, spec: string) {
  const refs = spec.includes(':') ? [] : await listRefs(dir)
  if (!refs.some(r => r.kind === 'branch' && r.name === spec)) {
    const tag = refs.find(r => r.name === spec)
    if (tag || /^[0-9a-f]{4,64}$/i.test(spec))
      return { name: spec, commit: tag?.commit ?? await openCommit(dir, spec), fork: null, branch: false }
  }
  return { ...await openHead(event, repo, dir, spec), branch: true }
}

/** The Git LFS files that a fork's commits add, into the upstream's `dir`: git brings only the pointers. */
export async function bringLfs(dir: string, fork: RepoRow, sha: string) {
  const forkDir = repoDir(dataDir(), fork.owner, fork.name)!
  if (!existsSync(join(forkDir, 'lfs')))
    return
  for (const { oid } of await lfsPointers(dir, [sha, '--not', '--branches']))
    await linkLfsObject(forkDir, dir, oid)
}

/**
 * A fork's pull request's head now: the fork's branch, brought into refs/pull/<n>/head if it moved. null when the fork
 * or its branch is gone (refs/pull/<n>/head keeps what it was).
 */
export async function syncForkPull(dir: string, number: number, pull: { head: string, headRepoId: number | null }) {
  const fork = pull.headRepoId ? repoById(pull.headRepoId) : undefined
  if (!fork)
    return null
  const forkDir = repoDir(dataDir(), fork.owner, fork.name)!
  const branch = (await listRefs(forkDir).catch(() => [])).find(r => r.kind === 'branch' && r.name === pull.head)
  if (!branch)
    return null
  const ref = `refs/pull/${number}/head`
  const was = (await git(dir, ['rev-parse', '--verify', '--quiet', ref]).catch(() => '')).trim()
  if (was !== branch.commit) {
    if (await hasCommit(dir, branch.commit))
      await git(dir, ['update-ref', ref, branch.commit])
    else
      await fetchLocal(dir, forkDir, branch.name, ref)
    await bringLfs(dir, fork, branch.commit)
  }
  return branch.commit
}

/**
 * A branch of `repo` moved: the open pull requests from it into the repo it's a fork of follow, their review threads
 * too, and their CI runs once it's let (actionsOnPull).
 */
export async function forkMoved(repo: RepoRow, moved: PushedRef, userId: number | null) {
  if (!repo.forkId || !moved.ref.startsWith('refs/heads/'))
    return
  const pulls = all<{ issueId: number, number: number, repoId: number, base: string, head: string, headRepoId: number }>(
    `SELECT p.issue_id AS issueId, i.number, i.repo_id AS repoId, p.base, p.head, p.head_repo_id AS headRepoId
     FROM pull_requests p JOIN issues i ON i.id = p.issue_id
     WHERE p.head_repo_id = ? AND p.head = ? AND p.merged_at IS NULL AND i.closed_at IS NULL`,
    repo.id,
    moved.ref.slice(11),
  )
  for (const pull of pulls) {
    const upstream = repoById(pull.repoId)
    if (!upstream)
      continue
    const dir = repoDir(dataDir(), upstream.owner, upstream.name)!
    const was = (await git(dir, ['rev-parse', '--verify', '--quiet', `refs/pull/${pull.number}/head`]).catch(() => '')).trim()
    const sha = await syncForkPull(dir, pull.number, pull)
    if (was && sha && was !== sha) {
      await carryComments(dir, [pull], was, sha)
      pullMovedHook(upstream, pull.issueId, was, sha, userId)
      autoMergeMoved(upstream, pull, sha, userId)
      await dropApprovals(dir, upstream, pull.issueId, userId, sha)
      await askCodeOwners(dir, upstream, pull.issueId, userId, { head: sha, before: { head: was } })
      actionsOnPull(upstream, pull.issueId, 'synchronize', userId)
    }
  }
}
