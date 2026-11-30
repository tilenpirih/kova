import { z } from 'zod'

const body = z.object({ provider: z.string().min(1).max(500) })

/** Disconnects an account elsewhere; not the last way in (no password and no other). */
export default defineEventHandler(async event => {
  const user = requireUser(event)
  const { provider } = await readValidatedBody(event, body.parse)
  const others = one<{ n: number }>('SELECT count(*) AS n FROM user_identities WHERE user_id = ? AND provider != ?', user.id, provider)!.n
  if (!others && !one('SELECT 1 FROM users WHERE id = ? AND password_hash IS NOT NULL', user.id))
    throw createError({ statusCode: 400, statusMessage: 'Set a password first: it would be your last way to sign in' })
  run('DELETE FROM user_identities WHERE user_id = ? AND provider = ?', user.id, provider)
  return { ok: true }
})
