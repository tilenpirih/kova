import { z } from 'zod'

const body = z.object({ provider: z.string().min(1).max(500) })

/** Disconnects an account elsewhere; not the last way in (no password, passkey or other account). */
export default defineEventHandler(async event => {
  const user = requireUser(event)
  const { provider } = await readValidatedBody(event, body.parse)
  const others = one<{ n: number }>('SELECT count(*) AS n FROM user_identities WHERE user_id = ? AND provider != ?', user.id, provider)!.n
  if (!others && !one('SELECT 1 FROM users WHERE id = ? AND password_hash IS NOT NULL', user.id) && !one('SELECT 1 FROM passkeys WHERE user_id = ?', user.id))
    throw createError({ statusCode: 400, message: $t('Set a password first: it would be your last way to sign in') })
  if (run('DELETE FROM user_identities WHERE user_id = ? AND provider = ?', user.id, provider).changes)
    audit(event, 'auth.identity_removed', userTarget(user), { provider })
  return { ok: true }
})
