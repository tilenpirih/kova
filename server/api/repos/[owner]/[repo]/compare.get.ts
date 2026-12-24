import type { Commit } from '#shared/types/git'

// The commits it lists; `count` says how many there are.
const LISTED = 250

/**
 * Two branches, tags or commits side by side (?base=main&head=feature; owner:feature from a fork): the commits head
 * brings that base lacks. For two branches a pull request could be opened between them (`pull`): whether it merges
 * cleanly, and the open one for the same pair if there is one.
 */
export default defineEventHandler(async event => {
  const { repo, dir } = await openRepo(event)
  const query = getQuery(event)
  const base = await openSide(event, repo, dir, String(query.base ?? ''))
  const head = await openSide(event, repo, dir, String(query.head ?? ''))
  const mergeBase = (await git(dir, ['merge-base', base.commit, head.commit]).catch(() => '')).trim() || null
  const [commits, count] = mergeBase
    ? await Promise.all([
        log(dir, head.commit, { count: LISTED, range: mergeBase }) as Promise<Commit[]>,
        git(dir, ['rev-list', '--count', head.commit, `^${mergeBase}`]).then(Number),
      ])
    : [[], 0]
  const pull = base.branch && !base.fork && head.branch
  const { conflicts } = pull && commits.length ? await mergeTree(dir, base.commit, head.commit) : { conflicts: [] }
  const open = pull ? openPullLike(repo.id, { head: head.name, headRepoId: head.fork?.id ?? null, headOwner: head.fork?.owner ?? null }, base.name) : null
  return { base: String(query.base), head: String(query.head), mergeBase, headSha: head.commit, commits, count, pull, conflicts, open: open ?? null }
})
