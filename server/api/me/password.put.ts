import { z } from 'zod'

const body = z.object({ current: z.string().optional(), password: z.string().min(8, { error: () => t('At least 8 characters') }).max(200) })

/** A new password (the first one, for an account made by signing in elsewhere); every other session is signed out. */
export default defineEventHandler(async event => {
  const user = requireUser(event)
  rateLimit(event, `password:${user.id}`, 10, 15)
  const { current, password } = await readValidatedBody(event, body.parse)
  const hasPassword = !!one('SELECT 1 FROM users WHERE id = ? AND password_hash IS NOT NULL', user.id)
  if (hasPassword && !await checkPassword(user.name, current ?? ''))
    throw createError({ statusCode: 400, message: t('Your current password is wrong') })
  // The first one is a new way in, with nothing to show it's them but where they're signed in.
  if (!hasPassword)
    requireConfirmed(event)
  run('UPDATE users SET password_hash = ? WHERE id = ?', await hashPassword(password), user.id)
  audit(event, hasPassword ? 'auth.password_changed' : 'auth.password_set', userTarget(user))
  const session = startSession(event, user.id)
  // This browser's pushes go on.
  run('UPDATE push_subscriptions SET session = ? WHERE session = (SELECT token_hash FROM sessions WHERE rowid = ?)', session, event.context.sessionId ?? 0)
  run('DELETE FROM sessions WHERE user_id = ? AND token_hash != ?', user.id, session)
  return { ok: true }
})
