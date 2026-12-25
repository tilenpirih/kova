defineRouteMeta({
  openAPI: {
    tags: [
      'Issues',
    ],
    summary: 'Change an issue or pull request: title, text, state, labels, people, milestone, estimate',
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
              title: {
                type: 'string',
              },
              body: {
                type: 'string',
              },
              state: {
                type: 'string',
                enum: [
                  'open',
                  'closed',
                ],
              },
              labels: {
                type: 'array',
                items: {
                  type: 'integer',
                },
              },
              assignees: {
                type: 'array',
                items: {
                  type: 'string',
                },
              },
              milestone: {
                type: [
                  'integer',
                  'null',
                ],
              },
              estimateMinutes: {
                type: [
                  'integer',
                  'null',
                ],
              },
              dueOn: {
                type: [
                  'string',
                  'null',
                ],
                format: 'date',
                description: 'The day an issue is to be done by',
              },
              columnId: {
                type: [
                  'integer',
                  'null',
                ],
              },
              position: {
                type: 'number',
              },
              pinned: {
                type: 'boolean',
                description: 'On top of the repository\'s list, three at most',
              },
              locked: {
                type: 'boolean',
                description: 'Only people with write access comment',
              },
            },
            required: [],
          },
        },
      },
    },
  },
})

/**
 * Changes an issue. Its author may edit the title and text and close or reopen it; everything else needs write
 * access. Closing and reopening leave a line in the thread. Moving it to the board's last column closes it.
 */
export default defineEventHandler(async event => {
  const user = requireUser(event)
  const { dir, repo, access, issue } = await openIssue(event)
  const input = await readValidatedBody(event, issueChange.parse)
  const writer = hasAccess(access, 'write')
  const author = issue.authorId === user.id
  const metadata = ISSUE_METADATA.some(k => k in input)
  if ((!writer && !author) || (!writer && metadata))
    throw createError({ statusCode: 403, message: t('You need write access to this repository') })
  assertUnlocked(issue, access)

  changeIssue(repo, issue, input, user.id)
  // Commits that came to a pull request while it was closed.
  if (issue.closedAt)
    await dropApprovals(dir, repo, issue.id, user.id)
  return { ok: true }
})
