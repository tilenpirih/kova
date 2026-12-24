defineRouteMeta({
  openAPI: {
    tags: [
      'Repositories',
    ],
    summary: 'Repositories you can see, 30 a page, with how many there are',
  },
})

/** Explore's and the home page's repositories: findRepos' filters, a page at a time and counted. */
export default defineEventHandler(event => {
  const { repos, count } = findRepos(event.context.user, getQuery(event), 30)
  const total = count()
  return { count: total, pages: Math.ceil(total / 30), repos }
})
