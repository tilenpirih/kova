/**
 * Back from the provider. A known identity signs in its account (asking for its two-factor code first, if it has
 * one); a new one gets an account while registration is open, unless an account has that email: then they sign in
 * with its password and connect the provider in Settings, so no one takes over an account by an email address alone.
 * From Settings (link), it's connected to the signed-in account.
 */
export default defineEventHandler(async event => {
  const provider = oauthProvider(getRouterParam(event, 'provider') ?? '')
  const query = getQuery(event)
  let saved: { provider: string, state: string, verifier: string, next: string, link: boolean, invite?: string } | undefined
  try {
    saved = JSON.parse(getCookie(event, 'oauth_state') ?? '')
  }
  catch {}
  deleteCookie(event, 'oauth_state', { path: '/api/auth/oauth' })
  const fail = (message: string) => sendRedirect(event, `${saved?.link ? '/settings?tab=security&' : '/login?'}error=${encodeURIComponent(message)}`)

  if (query.error)
    return fail(t('{provider} said: {error}', { provider: provider.name, error: String(query.error_description || query.error) }))
  if (!saved || saved.provider !== provider.id || !query.state || saved.state !== query.state || !query.code)
    return fail(t('That sign-in expired or didn\'t start here. Try again.'))
  let profile: Profile
  try {
    profile = await oauthProfile(provider, String(query.code), saved.verifier)
  }
  catch (e) {
    return fail(t('Couldn\'t sign in with {provider}: {error}', { provider: provider.name, error: (e as Error).message }))
  }
  const linked = one<{ userId: number }>('SELECT user_id AS userId FROM user_identities WHERE provider = ? AND subject = ?', provider.key, profile.subject)

  if (saved.link) {
    const user = event.context.user
    if (!user)
      return fail(t('Sign in first'))
    const refused = unconfirmed(event)
    if (refused)
      return fail(refused.message)
    if (linked && linked.userId !== user.id)
      return fail(t('That {provider} account is connected to someone else here', { provider: provider.name }))
    if (run('INSERT OR IGNORE INTO user_identities (provider, subject, user_id, login) VALUES (?, ?, ?, ?)', provider.key, profile.subject, user.id, profile.login).changes)
      audit(event, 'auth.identity_added', userTarget(user), { name: `${provider.name} (${profile.login})` })
    return sendRedirect(event, '/settings?tab=security')
  }

  let userId = linked?.userId
  if (linked && one('SELECT 1 FROM users WHERE id = ? AND disabled_at IS NOT NULL', linked.userId)) {
    auditFailedSignIn(event, one<{ name: string }>('SELECT name FROM users WHERE id = ?', linked.userId)!.name, 'disabled')
    return fail(t('This account is turned off. Ask an admin.'))
  }
  if (!userId) {
    // An invite makes the account with the address it was sent to, sign-up open or not.
    let invite: UserLink | undefined
    try {
      invite = saved.invite ? openLink(saved.invite, 'invite') : undefined
    }
    catch {
      return fail(t('That invite has expired or was already used. Ask for a new one.'))
    }
    const email = invite?.email ?? profile.email
    if (!email)
      return fail(t('Your {provider} account has no verified email address', { provider: provider.name }))
    if (one('SELECT 1 FROM users WHERE email = ?', email))
      return fail(t('An account with your email address exists. Sign in with its password, then connect {provider} in Settings → Security.', { provider: provider.name }))
    const isFirst = () => !one(`SELECT 1 FROM users WHERE kind = 'user' LIMIT 1`)
    if (!isFirst() && !invite && event.context.site.registration !== 'open')
      return fail(t('Registration is closed. Ask an admin for an invite or an account, then connect {provider} to it in Settings → Security.', { provider: provider.name }))
    userId = transaction(() => {
      if (invite)
        markLinkUsed(invite.id)
      const id = insert('INSERT INTO users (name, full_name, email, is_admin) VALUES (?, ?, ?, ?)', freeName(profile.login || email.split('@')[0]!), profile.name.slice(0, 100), email, isFirst() || invite?.isAdmin ? 1 : 0)
      run('INSERT INTO user_identities (provider, subject, user_id, login) VALUES (?, ?, ?, ?)', provider.key, profile.subject, id, profile.login)
      return id
    })
    audit(event, 'user.created', { type: 'user', id: userId, name: one<{ name: string }>('SELECT name FROM users WHERE id = ?', userId)!.name }, { via: invite ? 'invite' : provider.name })
  }
  if (one('SELECT 1 FROM users WHERE id = ? AND totp_enabled_at IS NOT NULL', userId)) {
    awaitCode(event, userId)
    return sendRedirect(event, `/login?code=1&next=${encodeURIComponent(saved.next)}`)
  }
  startSession(event, userId, provider.name)
  return sendRedirect(event, saved.next)
})
