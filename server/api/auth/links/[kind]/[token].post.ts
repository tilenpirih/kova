import { z } from 'zod'

const invite = z.object({
  name: z.string().trim().regex(/^[\w-][\w.-]*$/, { error: () => t('Letters, digits, - _ and . only') }).max(39),
  fullName: z.string().trim().max(100).default(''),
  password: z.string().min(8, { error: () => t('At least 8 characters') }).max(200),
})
const reset = z.object({ password: z.string().min(8, { error: () => t('At least 8 characters') }).max(200) })

/**
 * Uses a link. An invite makes the account (with the invited address) and signs it in. A new password replaces the
 * old and signs out every session; then it signs in, unless the account has two-factor sign-in, which the link
 * doesn't stand in for (they sign in with the new password and their code).
 */
export default defineEventHandler(async event => {
  rateLimit(event, `link:${clientIp(event)}`, 20, 15)
  const kind = getRouterParam(event, 'kind')
  if (kind !== 'invite' && kind !== 'reset')
    throw createError({ statusCode: 404, message: t('No such link') })
  const link = openLink(getRouterParam(event, 'token') ?? '', kind)
  if (kind === 'invite') {
    const input = await readValidatedBody(event, invite.parse)
    const hash = await hashPassword(input.password)
    const id = transaction(() => {
      markLinkUsed(link.id)
      assertFreeName(input.name)
      if (one('SELECT 1 FROM users WHERE email = ?', link.email))
        throw createError({ statusCode: 409, message: t('An account with this email exists') })
      return insert('INSERT INTO users (name, full_name, email, password_hash, is_admin) VALUES (?, ?, ?, ?, ?)', input.name, input.fullName, link.email, hash, Number(link.isAdmin))
    })
    audit(event, 'user.created', userTarget({ id, name: input.name }), { via: 'invite', admin: !!link.isAdmin }, { id, name: input.name })
    startSession(event, id, 'password')
    return { signedIn: true }
  }
  const { password } = await readValidatedBody(event, reset.parse)
  const user = one<{ totp: string | null }>('SELECT totp_enabled_at AS totp FROM users WHERE id = ? AND disabled_at IS NULL', link.userId)
  if (!user)
    throw createError({ statusCode: 404, message: t('This account is turned off') })
  const hash = await hashPassword(password)
  transaction(() => {
    markLinkUsed(link.id)
    run('UPDATE users SET password_hash = ? WHERE id = ?', hash, link.userId)
    run('DELETE FROM sessions WHERE user_id = ?', link.userId)
  })
  const name = one<{ name: string }>('SELECT name FROM users WHERE id = ?', link.userId)!.name
  audit(event, 'auth.password_reset', userTarget({ id: link.userId!, name }), {}, { id: link.userId!, name })
  if (user.totp)
    return { signedIn: false }
  startSession(event, link.userId!, 'password')
  return { signedIn: true }
})
