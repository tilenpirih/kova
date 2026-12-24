/** A link (one day, one use) for someone to set a new password; emailed to them when the server has SMTP. */
export default defineEventHandler(event => {
  const admin = requireAdmin(event)
  const user = one<{ id: number, email: string | null, name: string, locale: string | null }>(`SELECT id, email, name, locale FROM users u WHERE id = ? AND kind = 'user' AND ${NOT_BOT}`, Number(getRouterParam(event, 'id')))
  if (!user)
    throw createError({ statusCode: 404, message: t('No such user') })
  const url = createLink('reset', user.email ?? '', { userId: user.id, createdBy: admin.id })
  audit(event, 'user.reset_link', userTarget(user))
  const site = event.context.site.name
  // No email (an LDAP account without one): the admin hands the link over.
  const to = user.email
  if (!to)
    return { url, mailed: false }
  withLocale(user.locale ?? getLocale(), () => sendMail(
    to,
    t('A new password for {site}', { site }),
    `${t('{admin} sent you a link to set a new password for {name} on {site} (it works for a day):', { admin: admin.fullName || admin.name, name: user.name, site })}\n${url}\n`,
  ))
  return { url, mailed: canMail() }
})
