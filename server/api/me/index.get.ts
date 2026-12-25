defineRouteMeta({
  openAPI: {
    tags: ['You'],
    summary: 'Who the token or session is',
  },
})

/** Who is asking: for a script, or another Kova a migration was started on. */
export default defineEventHandler(event => {
  const { id, name, fullName, isAdmin } = requireUser(event)
  return { id, name, fullName, isAdmin }
})
