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
                description: 'The branch with the changes',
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
})

/** Opens a pull request from one branch into another of the same repo. One open pull request per pair. */
export default defineEventHandler(async event => {
  const user = requireUser(event)
  const { repo, dir } = await openRepo(event)
  const input = await readValidatedBody(event, body.parse)
  const [head, base] = [await openBranch(dir, input.head), await openBranch(dir, input.base)]
  if (head.name === base.name)
    throw createError({ statusCode: 400, statusMessage: 'Pick two different branches' })
  if (!(await git(dir, ['rev-list', '--count', `${base.commit}..${head.commit}`])).trim().replace(/^0$/, ''))
    throw createError({ statusCode: 400, statusMessage: `${base.name} already has everything on ${head.name}` })
  const open = one<{ number: number }>(
    `SELECT i.number FROM pull_requests p JOIN issues i ON i.id = p.issue_id WHERE i.repo_id = ? AND p.head = ? AND p.base = ? AND i.closed_at IS NULL`,
    repo.id,
    head.name,
    base.name,
  )
  if (open)
    throw createError({ statusCode: 409, statusMessage: `#${open.number} already asks to merge ${head.name} into ${base.name}` })
  const { number, id } = transaction(() => {
    const next = one<{ n: number }>('SELECT coalesce(max(number), 0) + 1 AS n FROM issues WHERE repo_id = ?', repo.id)!.n
    const id = insert('INSERT INTO issues (repo_id, number, title, body, author_id) VALUES (?, ?, ?, ?, ?)', repo.id, next, input.title, input.body, user.id)
    run('INSERT INTO pull_requests (issue_id, head, base, draft) VALUES (?, ?, ?, ?)', id, head.name, base.name, input.draft ? 1 : 0)
    return { number: next, id }
  })
  await git(dir, ['update-ref', `refs/pull/${number}/head`, head.commit])
  issueEvent(repo, id, 'opened', user.id)
  return { number }
})
