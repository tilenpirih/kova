/** A link (one day, one use) for someone to set a new password; emailed to them when the server has SMTP. */
export default defineEventHandler(event => {
  const admin = requireAdmin(event)
  const user = one<{ id: number, email: string, name: string }>(`SELECT id, email, name FROM users WHERE id = ? AND kind = 'user'`, Number(getRouterParam(event, 'id')))
  if (!user)
    throw createError({ statusCode: 404, statusMessage: 'No such user' })
  const url = createLink('reset', user.email, { userId: user.id, createdBy: admin.id })
  const site = event.context.site.name
  sendMail(user.email, `A new password for ${site}`, `${admin.fullName || admin.name} sent you a link to set a new password for ${user.name} on ${site} (it works for a day):\n${url}\n`)
  return { url, mailed: canMail() }
})
