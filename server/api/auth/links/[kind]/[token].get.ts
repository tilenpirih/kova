/** What an invite or a new-password link is for, if it still works. */
export default defineEventHandler(event => {
  const kind = getRouterParam(event, 'kind')
  if (kind !== 'invite' && kind !== 'reset')
    throw createError({ statusCode: 404, statusMessage: 'No such link' })
  const link = openLink(getRouterParam(event, 'token') ?? '', kind)
  const user = link.userId ? one<{ name: string }>('SELECT name FROM users WHERE id = ?', link.userId) : undefined
  return { kind, email: link.email, name: user?.name ?? null }
})
