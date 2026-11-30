import { z } from 'zod'

const body = z.object({ email: z.email().max(200), isAdmin: z.boolean().default(false) })

/**
 * Invites someone by email: a link (7 days, one use) to make their account with that address, even while sign-up is
 * closed. Emailed when the server has SMTP; the admin gets the link either way, to send it themselves.
 */
export default defineEventHandler(async event => {
  const admin = requireAdmin(event)
  const { email, isAdmin } = await readValidatedBody(event, body.parse)
  if (one('SELECT 1 FROM users WHERE email = ?', email))
    throw createError({ statusCode: 409, statusMessage: 'An account with this email exists' })
  const url = createLink('invite', email, { isAdmin, createdBy: admin.id })
  const site = event.context.site.name
  sendMail(email, `You're invited to ${site}`, `${admin.fullName || admin.name} invited you to ${site}.\n\nMake your account here (the link works for 7 days):\n${url}\n`)
  return { url, mailed: canMail() }
})
