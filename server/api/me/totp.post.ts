import { z } from 'zod'

const body = z.object({ code: z.string().trim().min(6).max(8) })

/**
 * Turns two-factor sign-in on, once a code from the app proves it's set up. Not for a token or a browser left open: on
 * someone else's phone it would lock out whose account it is.
 */
export default defineEventHandler(async event => {
  const user = requireConfirmed(event)
  rateLimit(event, `totp:${user.id}`, 10, 15)
  const { code } = await readValidatedBody(event, body.parse)
  const secret = one<{ secret: string | null }>('SELECT totp_secret AS secret FROM users WHERE id = ?', user.id)?.secret
  if (!secret || !acceptTotpCode(user.id, code, secret))
    throw createError({ statusCode: 400, message: t('That code is wrong or expired: try the next one') })
  run('UPDATE users SET totp_enabled_at = ? WHERE id = ?', now(), user.id)
  audit(event, 'auth.two_factor_enabled', userTarget(user))
  return { ok: true }
})
