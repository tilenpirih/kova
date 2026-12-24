import { z } from 'zod'

const body = z.object({ method: z.enum(['merge', 'rebase']).default('merge') })

/** Brings the base's new commits into the pull request's branch ("Update branch"). */
export default defineEventHandler(async event => {
  const user = requireUser(event)
  const { context } = await openPull(event, 'write')
  const { method } = await readValidatedBody(event, body.parse)
  return updatePull({ ...context, user }, method)
})
