defineRouteMeta({
  openAPI: {
    tags: [
      'Repositories',
    ],
    summary: 'List the protected tags',
  },
})

/** The repo's protected tags. */
export default defineEventHandler(async event => tagRules((await openRepo(event, 'maintain')).repo.id))
