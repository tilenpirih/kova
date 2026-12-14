/** The diff a pull request from ?head (a branch, or owner:branch from a fork) into ?base would show. */
export default defineEventHandler(async event => {
  const { repo, dir } = await openRepo(event)
  const query = getQuery(event)
  const base = await openBranch(dir, String(query.base ?? ''))
  const head = await openHead(event, repo, dir, String(query.head ?? ''))
  const mergeBase = (await git(dir, ['merge-base', base.commit, head.commit]).catch(() => '')).trim()
  return { patch: mergeBase ? await rangePatch(dir, mergeBase, head.commit) : '' }
})
