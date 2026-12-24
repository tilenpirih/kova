defineRouteMeta({
  openAPI: {
    tags: [
      'Repositories',
    ],
    summary: 'List repositories you can see',
    parameters: [
      {
        in: 'query',
        name: 'owner',
        description: 'Only this user\'s or organization\'s',
        schema: {
          type: 'string',
        },
      },
      {
        in: 'query',
        name: 'writable',
        description: 'Only those you can push to',
        schema: {
          type: 'boolean',
        },
      },
      {
        in: 'query',
        name: 'subgroups',
        description: 'With owner: its subgroups\' too',
        schema: {
          type: 'boolean',
        },
      },
      {
        in: 'query',
        name: 'mine',
        description: 'Only those you have a role in: yours, your organizations\', shared with you',
        schema: {
          type: 'boolean',
        },
      },
      {
        in: 'query',
        name: 'template',
        description: 'Only templates',
        schema: {
          type: 'boolean',
        },
      },
      {
        in: 'query',
        name: 'q',
        description: 'Words in the name, description or topics',
        schema: {
          type: 'string',
        },
      },
      {
        in: 'query',
        name: 'sort',
        description: 'updated (the default), stars or name',
        schema: {
          type: 'string',
        },
      },
      {
        in: 'query',
        name: 'page',
        description: 'From 1, 200 a page',
        schema: {
          type: 'integer',
        },
      },
    ],
  },
})

/** The repos the user can see, 200 at a time: findRepos has the filters. */
export default defineEventHandler(event => findRepos(event.context.user, getQuery(event), 200).repos)
