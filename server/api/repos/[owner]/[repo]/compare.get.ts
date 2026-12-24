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
  const open = openPullLike(repo.id, { head: head.name, headRepoId: head.fork?.id ?? null, headOwner: head.fork?.owner ?? null }, base.name)
  return { base: base.name, head: String(query.head), mergeBase, headSha: head.commit, commits, conflicts, open: open ?? null }
})
