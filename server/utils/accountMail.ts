import type { AuditTarget } from './audit'

// Emails about someone's own account, sent whether or not they want those about issues: a new way in, and a token that
// ends soon.

/** What the audit log's entries say about an account that its person hears of by email; the others, nobody needs to. */
function said(action: string, d: Record<string, unknown>) {
  const name = String(d.name ?? '')
  switch (action) {
    case 'auth.password_changed': return t('Your password was changed.')
    case 'auth.password_set': return t('A password was set for your account.')
    case 'auth.password_reset': return t('A new password was set with a link.')
    case 'auth.email_changed': return t('Your email address was changed to {email}. Password links go there from now on.', { email: String(d.to) })
    case 'auth.two_factor_disabled': return t('Two-factor sign-in was turned off.')
    case 'auth.passkey_added': return t('A passkey was added: {name}', { name })
    case 'auth.identity_added': return t('An account elsewhere signs you in now: {name}', { name })
    case 'auth.ssh_key_added': return t('An SSH key was added: {name}', { name })
    case 'auth.gpg_key_added': return t('A GPG key was added: {name}', { name })
    case 'auth.token_created': return t('An access token was made: {name}', { name })
  }
}

/** A new way into someone's account, or one lock less (audit.ts): an email to them, a new address's to the old one. */
export function tellOfChange(action: string, target: AuditTarget | undefined, details: Record<string, unknown>, ip: string | null) {
  if (!canMail() || !action.startsWith('auth.') || target?.type !== 'user' || !target.id)
    return
  const user = one<{ email: string | null, locale: string | null }>('SELECT email, locale FROM users WHERE id = ?', target.id)
  const to = action === 'auth.email_changed' ? details.from as string | null : user?.email
  if (!to)
    return
  withLocale(user?.locale ?? getLocale(), () => {
    const what = said(action, details)
    if (!what)
      return
    const site = getSite().name
    sendMail(
      to,
      t('Your {site} account ({name}): a security change', { site, name: target.name ?? '' }),
      `${what}${ip ? `\n${t('From the address {ip}.', { ip })}` : ''}\n\n${t('If that was you, there is nothing to do. If not, change your password and look through your sessions, keys and tokens:')}\n${siteUrl()}/settings?tab=security\n`,
    )
  })
}

const WARN_DAYS = 7

/**
 * Tells people by email that an access token of theirs, or of a repository's or an organization's that they made, stops
 * working in a week: whatever uses it would fail without a word. Once each; not one made for little longer than that.
 */
export function warnOfTokens() {
  if (!canMail())
    return
  const ending = all<{ id: number, name: string, login: string, email: string, locale: string | null, expiresAt: string, place: string | null, org: number }>(
    `SELECT t.id, t.name, u.name AS login, u.email, u.locale, t.expires_at AS expiresAt, coalesce(o.name, ro.name || '/' || r.name) AS place, o.id IS NOT NULL AS org
     FROM tokens t LEFT JOIN bots b ON b.user_id = t.user_id JOIN users u ON u.id = coalesce(b.created_by, t.user_id)
       LEFT JOIN users o ON o.id = b.org_id LEFT JOIN repos r ON r.id = b.repo_id LEFT JOIN users ro ON ro.id = r.owner_id
     WHERE t.warned_at IS NULL AND t.expires_at > ? AND t.expires_at <= ? AND julianday(t.expires_at) - julianday(t.created_at) > ?
       AND u.email IS NOT NULL AND u.disabled_at IS NULL`,
    now(),
    now(new Date(Date.now() + WARN_DAYS * 86_400_000)),
    WARN_DAYS + 1,
  )
  for (const { id, name, login, email, locale, expiresAt, place, org } of ending) {
    run('UPDATE tokens SET warned_at = ? WHERE id = ?', now(), id)
    const site = siteUrl()
    const page = !place ? '/settings?tab=tokens' : org ? `/${place}?tab=settings` : `/${place}/settings?tab=access`
    const day = expiresAt.slice(0, 10)
    withLocale(locale ?? getLocale(), () => sendMail(
      email,
      t('Access token “{name}” ends soon', { name }),
      `${place
        ? t('The access token “{name}” of {place} stops working on {day}. If something still uses it, make a new one:', { name, place, day })
        : t('Your access token “{name}” ({login}) stops working on {day}. If something still uses it, make a new one:', { name, login, day })}\n${site}${page}\n`,
    ))
  }
}
