import { z } from 'zod'

defineRouteMeta({
  openAPI: {
    tags: [
      'Pull requests',
    ],
    summary: 'Open a pull request',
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
              title: {
                type: 'string',
              },
              body: {
                type: 'string',
              },
              head: {
                type: 'string',
                description: 'The branch with the changes; owner:branch for one on a fork of this repository',
              },
              base: {
                type: 'string',
                description: 'The branch to merge into',
              },
              draft: {
                type: 'boolean',
              },
            },
            required: [
              'title',
              'head',
              'base',
            ],
          },
        },
      },
    },
  },
})

const body = z.object({
  title: z.string().trim().min(1).max(250),
  body: z.string().max(65_536).default(''),
  head: z.string().min(1),
  base: z.string().min(1),
  draft: z.boolean().default(false),
  reviewers: z.array(z.string()).max(20).default([]),
})

/**
 * Opens a pull request from one branch into another: of the same repo, or (head owner:branch) from a fork of it the
 * author can see. One open pull request per pair.
 */
export default defineEventHandler(async event => {
  const user = requireUser(event)
  const { repo, dir } = await openRepo(event)
  const input = await readValidatedBody(event, body.parse)
  const [head, base] = [await openHead(event, repo, dir, input.head), await openBranch(dir, input.base)]
  if (head.name === base.name && !head.fork)
    throw createError({ statusCode: 400, message: t('Pick two different branches') })
  if (!(await git(dir, ['rev-list', '--count', `${base.commit}..${head.commit}`])).trim().replace(/^0$/, ''))
    throw createError({ statusCode: 400, message: t('{name} already has everything on {name2}', { name: base.name, name2: input.head }) })
  const open = openPullLike(repo.id, { head: head.name, headRepoId: head.fork?.id ?? null, headOwner: head.fork?.owner ?? null }, base.name)
  if (open)
    throw createError({ statusCode: 409, message: t('#{number} already asks to merge {name} into {name2}', { number: open, name: input.head, name2: base.name }) })
  const number = await createPull(dir, repo, user.id, { title: input.title, body: input.body, head, base: base.name, draft: input.draft })
  if (input.reviewers.length) {
    const { id } = one<{ id: number }>('SELECT id FROM issues WHERE repo_id = ? AND number = ?', repo.id, number)!
    // With the code owners asked already.
    askReviewers(repo, { id, authorId: user.id }, [...askedReviewers(id), ...input.reviewers], user.id)
  }
  return { number }
})
