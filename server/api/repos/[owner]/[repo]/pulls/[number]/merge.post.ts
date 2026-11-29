import { z } from 'zod'

const body = z.object({ method: z.enum(['merge', 'squash', 'rebase']).default('merge') })

/** Merges the pull request, if the viewer may and it's ready (pulls.ts mergePull checks). */
export default defineEventHandler(async event => {
  const user = requireUser(event)
  const { context } = await openPull(event)
  const { method } = await readValidatedBody(event, body.parse)
  return mergePull({ ...context, user }, method)
})
