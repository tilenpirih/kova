import { z } from 'zod'

const body = z.object({ current: z.string().optional(), password: z.string().min(8, 'At least 8 characters').max(200) })

/** A new password (the first one, for an account made by signing in elsewhere); every other session is signed out. */
export default defineEventHandler(async event => {
  const user = requireUser(event)
  rateLimit(event, `password:${user.id}`, 10, 15)
  const { current, password } = await readValidatedBody(event, body.parse)
  const hasPassword = !!one('SELECT 1 FROM users WHERE id = ? AND password_hash IS NOT NULL', user.id)
  if (hasPassword && !await checkPassword(user.name, current ?? ''))
    throw createError({ statusCode: 400, statusMessage: 'Your current password is wrong' })
  run('UPDATE users SET password_hash = ? WHERE id = ?', await hashPassword(password), user.id)
  run('DELETE FROM sessions WHERE user_id = ?', user.id)
  startSession(event, user.id)
  return { ok: true }
})
