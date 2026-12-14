import { z } from 'zod'

const body = z.object({ code: z.string().trim().min(1).max(10) })

/** The two-factor code of someone who signed in with another account (oauth.ts awaitCode). */
export default defineEventHandler(async event => {
  rateLimit(event, `login:${clientIp(event)}`, 20, 15)
  const { code } = await readValidatedBody(event, body.parse)
  const userId = awaitingUser(event)
  if (!userId)
    throw createError({ statusCode: 400, message: $t('That sign-in expired. Start again.') })
  if (!acceptTotpCode(userId, code)) {
    const name = one<{ name: string }>('SELECT name FROM users WHERE id = ?', userId)!.name
    auditFailedSignIn(event, name, 'code')
    throw createError({ statusCode: 401, message: $t('Wrong code') })
  }
  awaitingUser(event, true)
  startSession(event, userId, 'oauth')
  return { ok: true }
})
