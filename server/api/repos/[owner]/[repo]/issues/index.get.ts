defineRouteMeta({
  openAPI: {
    tags: [
      'Issues',
    ],
    summary: 'List issues (not pull requests), 50 a page',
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
            'all',
          ],
        },
      },
      {
        in: 'query',
        name: 'label',
        description: 'A label\'s id',
        schema: {
          type: 'integer',
        },
      },
      {
        in: 'query',
        name: 'labels',
        description: 'Label names, comma-separated: issues that have every one; -: none',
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
        name: 'author',
        description: 'A username',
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
            'due',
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

// Whatever narrows or turns the list: what's pinned isn't what was asked for then.
const ASKED = ['label', 'labels', 'milestone', 'assignee', 'author', 'q', 'sort', 'page']

/**
 * Issues, a page (?page=) at a time, newest first unless ?sort= says otherwise. The filters: listIssues. The open ones
 * as they come have the pinned ones beside them (`pinned`).
 */
export default defineEventHandler(async event => {
  const { repo } = await openRepo(event)
  const query = getQuery(event)
  const plain = (query.state ?? 'open') === 'open' && !ASKED.some(key => query[key])
  return { ...listIssues(repo.id, event.context.user, query, ONLY_ISSUES), pinned: plain ? pinnedIssues(repo.id, event.context.user) : [] }
})
