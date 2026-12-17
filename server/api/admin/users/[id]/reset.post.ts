/** A link (one day, one use) for someone to set a new password; emailed to them when the server has SMTP. */
export default defineEventHandler(event => {
  const admin = requireAdmin(event)
  const user = one<{ id: number, email: string, name: string, locale: string | null }>(`SELECT id, email, name, locale FROM users WHERE id = ? AND kind = 'user'`, Number(getRouterParam(event, 'id')))
  if (!user)
    throw createError({ statusCode: 404, message: t('No such user') })
  const url = createLink('reset', user.email, { userId: user.id, createdBy: admin.id })
  audit(event, 'user.reset_link', userTarget(user))
  const site = event.context.site.name
  withLocale(user.locale ?? getLocale(), () => sendMail(
    user.email,
    t('A new password for {site}', { site }),
    `${t('{admin} sent you a link to set a new password for {name} on {site} (it works for a day):', { admin: admin.fullName || admin.name, name: user.name, site })}\n${url}\n`,
  ))
  return { url, mailed: canMail() }
})
