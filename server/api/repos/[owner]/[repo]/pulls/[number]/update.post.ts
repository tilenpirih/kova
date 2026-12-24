import { z } from 'zod'

defineRouteMeta({
  openAPI: {
    tags: [
      'Pull requests',
    ],
    summary: 'Bring a pull request\'s branch up to date with its base (a merge or a rebase)',
  },
})

const body = z.object({ method: z.enum(['merge', 'rebase']).default('merge') })

/** Brings the base's new commits into the pull request's branch ("Update branch"). */
export default defineEventHandler(async event => {
  const user = requireUser(event)
  const { context } = await openPull(event, 'write')
  const { method } = await readValidatedBody(event, body.parse)
  return updatePull({ ...context, user }, method)
})
