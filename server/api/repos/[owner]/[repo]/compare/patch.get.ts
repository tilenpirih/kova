/** The diff a pull request from ?head into ?base would show. */
export default defineEventHandler(async event => {
  const { dir } = await openRepo(event)
  const query = getQuery(event)
  const [base, head] = [await openBranch(dir, String(query.base ?? '')), await openBranch(dir, String(query.head ?? ''))]
  const mergeBase = (await git(dir, ['merge-base', base.commit, head.commit]).catch(() => '')).trim()
  return { patch: mergeBase ? await rangePatch(dir, mergeBase, head.commit) : '' }
})
