/** A pull request's diff: from where it left its base to its head (when merged, as it was then). */
export default defineEventHandler(async event => {
  const { dir, context } = await openPull(event)
  const { headSha, mergeBase } = await pullDetail(context)
  return { patch: headSha && mergeBase ? await rangePatch(dir, mergeBase, headSha) : '' }
})
