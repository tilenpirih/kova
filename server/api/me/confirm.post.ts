import { z } from 'zod'

const body = z.object({ password: z.string().min(1).max(200) })

/** Your password again: for an hour, this session may change how you sign in (requireConfirmed). */
export default defineEventHandler(async event => {
  const user = requireUser(event)
  rateLimit(event, `confirm:${user.id}`, 10, 15)
  const { password } = await readValidatedBody(event, body.parse)
  if (!await checkPassword(user.name, password) && !await ldapConfirms(user.id, password))
    throw createError({ statusCode: 400, message: t('Wrong password') })
  run('UPDATE sessions SET confirmed_at = ? WHERE rowid = ?', now(), event.context.sessionId ?? 0)
  return { ok: true }
})
