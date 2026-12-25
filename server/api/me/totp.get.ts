/**
 * Two-factor sign-in: whether it's on, and if not, a new secret to set up with (kept until it's confirmed with a
 * code, so the QR code stays the same on a reload).
 */
export default defineEventHandler(event => {
  const user = requireUser(event)
  const row = one<{ secret: string | null, enabledAt: string | null }>('SELECT totp_secret AS secret, totp_enabled_at AS enabledAt FROM users WHERE id = ?', user.id)!
  if (row.enabledAt)
    return { enabled: true as const }
  // A token that read it here would have the second factor of whoever turns it on after.
  if (!event.context.sessionId)
    throw createError({ statusCode: 403, message: t('An access token can\'t change how you sign in: do it in the browser') })
  const secret = row.secret ?? newTotpSecret()
  if (!row.secret)
    run('UPDATE users SET totp_secret = ? WHERE id = ?', secret, user.id)
  return { enabled: false as const, secret, uri: totpUri(secret, event.context.site.name, user.name) }
})
