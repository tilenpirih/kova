import { z } from 'zod'

defineRouteMeta({
  openAPI: {
    tags: [
      'Pull requests',
    ],
    summary: 'Merge a pull request (protected branches\' rules apply)',
    parameters: [
      {
        in: 'path',
        name: 'owner',
        required: true,
        schema: {
          type: 'string',
        },
      },
      {
        in: 'path',
        name: 'repo',
        required: true,
        schema: {
          type: 'string',
        },
      },
      {
        in: 'path',
        name: 'number',
        required: true,
        schema: {
          type: 'integer',
        },
      },
    ],
    requestBody: {
      required: true,
      content: {
        'application/json': {
          schema: {
            type: 'object',
            properties: {
              method: {
                type: 'string',
                enum: [
                  'merge',
                  'squash',
                  'rebase',
                ],
              },
              sha: {
                type: 'string',
                description: 'The head it was looked at: with commits since, it isn\'t merged',
              },
            },
            required: [],
          },
        },
      },
    },
  },
})

const body = z.object({ method: z.enum(['merge', 'squash', 'rebase']).default('merge'), sha: z.string().optional() })

/** Merges the pull request, if the viewer may and it's ready (pulls.ts mergePull checks). */
export default defineEventHandler(async event => {
  const user = requireUser(event)
  const { context } = await openPull(event)
  const { method, sha } = await readValidatedBody(event, body.parse)
  return mergePull({ ...context, user }, method, sha)
})
