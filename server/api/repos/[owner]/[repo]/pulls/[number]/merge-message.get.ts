import { z } from 'zod'

defineRouteMeta({
  openAPI: {
    tags: [
      'Pull requests',
    ],
    summary: 'What the commit of a merge would say, to change it first (merge\'s `message`)',
  },
})

const query = z.object({ method: z.enum(MERGE_METHODS).optional() })

export default defineEventHandler(async event => {
  const { context } = await openPull(event, 'write')
  const { method = mergeMethods(context.repo)[0]! } = await getValidatedQuery(event, query.parse)
  const { mergeBase, headSha } = await pullDetail(context)
  return { message: mergeBase && headSha ? await mergeMessage(context, method, mergeBase, headSha) : '' }
})
