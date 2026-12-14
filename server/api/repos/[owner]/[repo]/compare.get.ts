import type { Commit } from '#shared/types/git'

/**
 * Two branches side by side, for opening a pull request (?base=main&head=feature, or head=owner:feature from a fork):
 * the commits head brings, whether it merges cleanly, and an open pull request for the same pair if there is one.
 */
export default defineEventHandler(async event => {
  const { repo, dir } = await openRepo(event)
  const query = getQuery(event)
  const base = await openBranch(dir, String(query.base ?? ''))
  const head = await openHead(event, repo, dir, String(query.head ?? ''))
  const mergeBase = (await git(dir, ['merge-base', base.commit, head.commit]).catch(() => '')).trim() || null
  const commits: Commit[] = mergeBase ? await log(dir, head.commit, { count: 250, range: mergeBase }) : []
  const { conflicts } = commits.length ? await mergeTree(dir, base.commit, head.commit) : { conflicts: [] }
  const open = one<{ number: number }>(
    `SELECT i.number FROM pull_requests p JOIN issues i ON i.id = p.issue_id
     WHERE i.repo_id = ? AND p.head = ? AND p.head_repo_id IS ? AND p.base = ? AND i.closed_at IS NULL`,
    repo.id,
    head.name,
    head.fork?.id ?? null,
    base.name,
  )
  return { base: base.name, head: String(query.head), mergeBase, headSha: head.commit, commits, conflicts, open: open?.number ?? null }
})
