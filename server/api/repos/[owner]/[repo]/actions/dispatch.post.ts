import { z } from 'zod'

defineRouteMeta({
  openAPI: {
    tags: [
      'CI',
    ],
    summary: 'Run a workflow that has workflow_dispatch',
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
    ],
    requestBody: {
      required: true,
      content: {
        'application/json': {
          schema: {
            type: 'object',
            properties: {
              workflow: {
                type: 'string',
                description: 'Its file, e.g. .github/workflows/deploy.yml',
              },
              branch: {
                type: 'string',
              },
              inputs: {
                type: 'object',
                additionalProperties: {
                  type: 'string',
                },
              },
            },
            required: [
              'workflow',
              'branch',
            ],
          },
        },
      },
    },
  },
})

const body = z.object({
  workflow: z.string().min(1).max(300),
  branch: z.string().min(1).max(250),
  inputs: z.record(z.string(), z.string().max(10_000)).default({}),
})

/** "Run workflow": a workflow with workflow_dispatch, from a branch's head. */
export default defineEventHandler(async event => {
  const { repo, dir } = await openRepo(event, 'write')
  const user = requireUser(event)
  const input = await readValidatedBody(event, body.parse)
  if (!await isRefName(`refs/heads/${input.branch}`))
    throw createError({ statusCode: 400, statusMessage: 'Not a branch name' })
  const id = await dispatchWorkflow(repo, dir, input.workflow, input.branch, input.inputs, user.id)
  if (!id)
    throw createError({ statusCode: 400, statusMessage: 'That workflow can\'t be run by hand on this branch (no workflow_dispatch), or no runner has registered' })
  return { number: runById(id)!.number }
})
