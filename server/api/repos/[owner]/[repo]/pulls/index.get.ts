defineRouteMeta({
  openAPI: {
    tags: [
      'Pull requests',
    ],
    summary: 'List pull requests, 50 a page',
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
        in: 'query',
        name: 'state',
        description: '',
        schema: {
          type: 'string',
          enum: [
            'open',
            'closed',
            'merged',
            'all',
          ],
        },
      },
      {
        in: 'query',
        name: 'labels',
        description: 'Label names, comma-separated: those that have every one; -: none',
        schema: {
          type: 'string',
        },
      },
      {
        in: 'query',
        name: 'assignee',
        description: 'A username; -: no one',
        schema: {
          type: 'string',
        },
      },
      {
        in: 'query',
        name: 'author',
        description: 'A username',
        schema: {
          type: 'string',
        },
      },
      {
        in: 'query',
        name: 'milestone',
        description: 'A milestone\'s id; -: none',
        schema: {
          type: 'string',
        },
      },
      {
        in: 'query',
        name: 'q',
        description: 'Words in the title or text, or #12',
        schema: {
          type: 'string',
        },
      },
      {
        in: 'query',
        name: 'sort',
        description: '',
        schema: {
          type: 'string',
          enum: [
            'newest',
            'oldest',
            'updated',
            'comments',
          ],
        },
      },
      {
        in: 'query',
        name: 'page',
        description: 'From 1',
        schema: {
          type: 'integer',
        },
      },
    ],
  },
})

/**
 * Pull requests, a page (?page=) at a time, newest first unless ?sort= says otherwise: ?state=open (default), closed
 * (merged ones too), merged or all; the other filters as for issues (listIssues). Open ones say how their checks and
 * reviews stand.
 */
export default defineEventHandler(async event => {
  const { repo, dir } = await openRepo(event)
  const { issues, ...list } = listIssues(repo.id, event.context.user, getQuery(event), ONLY_PULLS)
  const open = issues.filter(i => i.state === 'open')
  const reviews = reviewStates(open.map(i => i.id))
  // Their commits by the refs, kept in memory, not a process each: the branch, or what a fork's was when last seen.
  const refs = open.length ? new Map((await listRefs(dir)).filter(r => r.kind === 'branch').map(r => [r.name, r.commit])) : new Map<string, string>()
  const checks = combinedStates(repo.id, open.flatMap(i => refs.get(i.pull!.head) ?? []))
  return {
    ...list,
    pulls: issues.map(i => ({ ...i, review: reviews.get(i.id), check: i.state === 'open' && !i.pull!.headOwner ? checks[refs.get(i.pull!.head) ?? ''] : undefined })),
  }
})
