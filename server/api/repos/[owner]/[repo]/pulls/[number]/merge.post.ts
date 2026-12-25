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
                description: 'Without it, the way the repository prefers',
                enum: [
                  'merge',
                  'squash',
                  'rebase',
                ],
              },
              message: {
                type: 'string',
                description: 'What the commit says, instead of what GET …/merge-message has (a rebase keeps its commits\' own)',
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

const body = z.object({ method: z.enum(MERGE_METHODS).optional(), sha: z.string().optional(), message: z.string().max(65_536).optional() })

/** Merges the pull request, if the viewer may and it's ready (pulls.ts mergePull checks). */
export default defineEventHandler(async event => {
  const user = requireUser(event)
  const { context } = await openPull(event)
  const { method = mergeMethods(context.repo)[0]!, sha, message } = await readValidatedBody(event, body.parse)
  return mergePull({ ...context, user }, method, { seen: sha, message })
})
