import { z } from 'zod'

const body = z.object({ password: z.string().min(1) })

/** Turns two-factor sign-in off; takes the password, so a forgotten open session can't. */
export default defineEventHandler(async event => {
  const user = requireUser(event)
  rateLimit(event, `totp:${user.id}`, 10, 15)
  const { twoFactor } = event.context.site
  if (twoFactor === 'everyone' || (twoFactor === 'admins' && user.isAdmin))
    throw createError({ statusCode: 403, message: t('This site asks for it: it stays on') })
  const { password } = await readValidatedBody(event, body.parse)
  if (!await checkPassword(user.name, password) && !await ldapConfirms(user.id, password))
    throw createError({ statusCode: 400, message: t('Wrong password') })
  run('UPDATE users SET totp_secret = NULL, totp_enabled_at = NULL, totp_last_step = NULL WHERE id = ?', user.id)
  audit(event, 'auth.two_factor_disabled', userTarget(user))
  return { ok: true }
})
