/** The commits a pull request brings (or brought), oldest last. */
export default defineEventHandler(async event => {
  const { dir, context } = await openPull(event)
  const { headSha, mergeBase } = await pullDetail(context)
  return headSha && mergeBase ? log(dir, headSha, { count: 250, range: mergeBase }) : []
})
