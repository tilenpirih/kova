import { z } from 'zod'

defineRouteMeta({
  openAPI: {
    tags: [
      'CI',
    ],
    summary: 'Set a commit status (GitHub\'s fields), as an outside CI',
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
        name: 'sha',
        required: true,
        schema: {
          type: 'string',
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
              state: {
                type: 'string',
                enum: [
                  'pending',
                  'success',
                  'failure',
                  'error',
                ],
              },
              context: {
                type: 'string',
                description: 'Default "default"',
              },
              description: {
                type: 'string',
              },
              target_url: {
                type: 'string',
              },
            },
            required: [
              'state',
            ],
          },
        },
      },
    },
  },
})

// GitHub's field names, so a CI's GitHub status step can post here unchanged (but for the URL).
const body = z.object({
  state: z.enum(['pending', 'success', 'failure', 'error']),
  target_url: z.url({ protocol: /^https?$/ }).max(2000).nullish(),
  description: z.string().max(140).nullish(),
  context: z.string().trim().min(1).max(100).default('default'),
})

/**
 * Sets a commit's status for one context, for an outside CI: POST /api/repos/<owner>/<repo>/statuses/<sha> with a
 * personal access token (Authorization: Bearer <token>) of someone with write access.
 */
export default defineEventHandler(async event => {
  const user = requireUser(event)
  const { repo, dir } = await openRepo(event, 'write')
  const sha = await openCommit(dir, getRouterParam(event, 'sha') ?? '')
  const input = await readValidatedBody(event, body.parse)
  setCommitStatus(repo.id, sha, { context: input.context, state: input.state, description: input.description ?? '', targetUrl: input.target_url ?? '', creatorId: user.id })
  return { sha, context: input.context, state: input.state }
})
