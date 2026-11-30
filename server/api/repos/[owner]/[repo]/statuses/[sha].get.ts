defineRouteMeta({
  openAPI: {
    tags: [
      'CI',
    ],
    summary: 'A commit\'s statuses',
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
  },
})

/** A commit's checks and their combined state (GitHub's "combined status"). */
export default defineEventHandler(async event => {
  const { repo, dir } = await openRepo(event)
  const sha = await openCommit(dir, getRouterParam(event, 'sha') ?? '')
  const checks = commitChecks(repo.id, sha)
  return { sha, state: combinedState(checks.map(c => c.state)), checks }
})
