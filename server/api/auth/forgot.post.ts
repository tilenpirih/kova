import { z } from 'zod'

const body = z.object({ login: z.string().trim().min(1).max(200) })

/**
 * "Forgot password": a link to set a new one, by email, when the server sends email. The answer is the same whether
 * the account exists or not, so it doesn't tell who has one.
 */
export default defineEventHandler(async event => {
  rateLimit(event, `forgot:${clientIp(event)}`, 5, 15)
  const { login } = await readValidatedBody(event, body.parse)
  if (!canMail())
    throw createError({ statusCode: 400, message: $t('This server sends no email: ask an admin for a link to set a new password') })
  const user = one<{ id: number, email: string, name: string, locale: string | null }>(
    `SELECT id, email, name, locale FROM users WHERE kind = 'user' AND disabled_at IS NULL AND email IS NOT NULL AND (name = ? OR email = ?)`,
    login,
    login,
  )
  if (user) {
    const url = createLink('reset', user.email, { userId: user.id })
    // In their language if they chose one; else in the one they asked in.
    const site = event.context.site.name
    sendMail(
      user.email,
      $t('A new password for {site}', { site }, user.locale),
      `${$t('Someone (hopefully you) asked to set a new password for {name}. The link works for a day:', { name: user.name }, user.locale)}\n${url}\n\n${$t('If it wasn\'t you, ignore this email: nothing changes.', {}, user.locale)}\n`,
    )
  }
  return { ok: true }
})
