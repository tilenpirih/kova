const RECENT = 2 * 3600_000

/**
 * Branches you pushed a moment ago with no pull request yet, to offer one: this repo's, and your forks' of it. On a
 * fork's own page, for the repo it's a fork of.
 */
export default defineEventHandler(async event => {
  const { repo } = await openRepo(event)
  const user = event.context.user
  const upstream = repo.forkId ? repoById(repo.forkId) : undefined
  const into = upstream ?? repo
  if (!user || into.archivedAt || !accessTo(into, user))
    return []
  const pushes = all<{ repoId: number, ref: string }>(
    `SELECT a.repo_id AS repoId, json_extract(a.data, '$.ref') AS ref, max(a.id) AS last FROM activity a JOIN repos r ON r.id = a.repo_id
     WHERE a.actor_id = ? AND a.kind = 'push' AND a.created_at > ? AND ${upstream ? 'r.id = ?' : '? IN (r.id, r.fork_id)'}
     GROUP BY a.repo_id, ref ORDER BY last DESC LIMIT 5`,
    user.id,
    new Date(Date.now() - RECENT).toISOString(),
    repo.id,
  )
  const dir = repoDir(useRuntimeConfig().dataDir, into.owner, into.name)!
  const intoRefs = await listRefs(dir)
  const base = await defaultBranch(dir, intoRefs)
  const found: { owner: string, name: string, base: string, head: string }[] = []
  for (const push of pushes.filter(p => p.ref.startsWith('refs/heads/'))) {
    const from = push.repoId === into.id ? into : repoById(push.repoId)!
    const fork = from.id !== into.id
    const name = push.ref.slice(11)
    const fromDir = fork ? repoDir(useRuntimeConfig().dataDir, from.owner, from.name)! : dir
    const refs = fork ? await listRefs(fromDir) : intoRefs
    const tip = refs.find(r => r.kind === 'branch' && r.name === name)?.commit
    if (!base || !tip || name === await defaultBranch(fromDir, refs))
      continue
    // Open, or merged as it is now. One closed without merging may be asked for again.
    const pull = one(
      `SELECT 1 FROM pull_requests p JOIN issues i ON i.id = p.issue_id
       WHERE i.repo_id = ? AND p.head = ? AND ${fork ? 'p.head_repo_id = ?' : '? IS NOT NULL AND p.head_owner IS NULL'} AND (i.closed_at IS NULL OR (p.merged_at IS NOT NULL AND p.head_sha = ?))`,
      into.id,
      name,
      from.id,
      tip,
    )
    // Nothing on it that the base doesn't have.
    const baseSha = intoRefs.find(r => r.kind === 'branch' && r.name === base)!.commit
    if (!pull && await isAhead(fromDir, baseSha, tip))
      found.push({ owner: into.owner, name: into.name, base, head: fork ? `${from.owner}:${name}` : name })
  }
  return found.slice(0, 2)
})

/** Whether `tip` has a commit that `base` doesn't. A fork may not have the base's newest: then it has something of its own, as far as anyone can tell. */
async function isAhead(dir: string, base: string, tip: string) {
  return !!(await git(dir, ['rev-list', '-n1', tip, `^${base}`, '--']).catch(() => tip)).trim()
}
