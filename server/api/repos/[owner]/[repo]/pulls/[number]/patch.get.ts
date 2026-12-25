/**
 * A pull request's diff: from where it left its base to its head (when merged, as it was then); `?since=review`: only
 * what changed since your last review of it.
 */
export default defineEventHandler(async event => {
  const { dir, context } = await openPull(event)
  const detail = await pullDetail(context)
  const { headSha, mergeBase } = detail
  const from = (getQuery(event).since === 'review' && await sinceReview(dir, detail)) || mergeBase
  return headSha && from ? shownPatch(event, dir, from, headSha) : { patch: '', generated: [] }
})
