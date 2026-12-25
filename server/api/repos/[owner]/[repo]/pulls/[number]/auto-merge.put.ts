import { z } from 'zod'

defineRouteMeta({
  openAPI: {
    tags: [
      'Pull requests',
    ],
    summary: 'Merge a pull request by itself once its approvals and checks are in (at once if they are)',
  },
})

const body = z.object({ method: z.enum(MERGE_METHODS).optional() })

/** Sets a pull request to merge when it's ready, in the viewer's name; for those who may merge it. */
export default defineEventHandler(async event => {
  const user = requireUser(event)
  const { issue, context } = await openPull(event)
  const { method = mergeMethods(context.repo)[0]! } = await readValidatedBody(event, body.parse)
  const detail = await pullDetail(context)
  if (!detail.canAutoMerge) {
    // Ready already (a check may have passed since the page was opened): then now.
    if (!detail.blocked)
      return { merged: !!(await mergePull({ ...context, user }, method)).sha }
    throw createError({ statusCode: 409, message: detail.blocked })
  }
  setAutoMerge(issue.id, method, user.id, detail.headSha)
  await tryAutoMerge(issue.id)
  return { merged: !!findPull(issue.id)?.mergedAt }
})
