/** What ?head (a branch, a tag, a commit, or owner:branch from a fork) changed since it left ?base: a pull request's diff. */
export default defineEventHandler(async event => {
  const { repo, dir } = await openRepo(event)
  const query = getQuery(event)
  const base = await openSide(event, repo, dir, String(query.base ?? ''))
  const head = await openSide(event, repo, dir, String(query.head ?? ''))
  const mergeBase = (await git(dir, ['merge-base', base.commit, head.commit]).catch(() => '')).trim()
  return mergeBase ? shownPatch(event, dir, mergeBase, head.commit) : { patch: '', generated: [] }
})
