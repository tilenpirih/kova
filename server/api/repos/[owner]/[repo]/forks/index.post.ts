import { z } from 'zod'

defineRouteMeta({
  openAPI: {
    tags: ['Repositories'],
    summary: 'Fork a repository: a copy of its branches and tags under you or one of your organizations',
    requestBody: {
      required: true,
      content: {
        'application/json': {
          schema: {
            type: 'object',
            properties: {
              owner: { type: 'string', description: 'You, or an organization you can make repositories in' },
              name: { type: 'string', description: 'Its name there (default: the repository\'s)' },
            },
            required: ['owner'],
          },
        },
      },
    },
  },
})

const body = z.object({ owner: z.string().min(1), name: repoName.optional() })

/** Forks a repo the user can read. `existing`: they had a fork of it there already, which is the answer. */
export default defineEventHandler(async event => {
  const user = requireUser(event)
  const { repo, dir } = await openRepo(event)
  const input = await readValidatedBody(event, body.parse)
  return forkRepo(event, user, repo, dir, input.owner, input.name ?? repo.name)
})
