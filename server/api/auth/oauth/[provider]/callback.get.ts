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
    return fail(`${provider.name} said: ${query.error_description || query.error}`)
  if (!saved || saved.provider !== provider.id || !query.state || saved.state !== query.state || !query.code)
    return fail('That sign-in expired or didn\'t start here. Try again.')
  let profile: Profile
  try {
    profile = await oauthProfile(provider, String(query.code), saved.verifier)
  }
  catch (e) {
    return fail(`Couldn't sign in with ${provider.name}: ${(e as Error).message}`)
  }
  const linked = one<{ userId: number }>('SELECT user_id AS userId FROM user_identities WHERE provider = ? AND subject = ?', provider.key, profile.subject)

  if (saved.link) {
    const user = event.context.user
    if (!user)
      return fail('Sign in first')
    if (linked && linked.userId !== user.id)
      return fail(`That ${provider.name} account is connected to someone else here`)
    run('INSERT OR IGNORE INTO user_identities (provider, subject, user_id, login) VALUES (?, ?, ?, ?)', provider.key, profile.subject, user.id, profile.login)
    return sendRedirect(event, '/settings?tab=security')
  }

  let userId = linked?.userId
  if (linked && one('SELECT 1 FROM users WHERE id = ? AND disabled_at IS NOT NULL', linked.userId))
    return fail('This account is turned off. Ask an admin.')
  if (!userId) {
    // An invite makes the account with the address it was sent to, sign-up open or not.
    let invite: UserLink | undefined
    try {
      invite = saved.invite ? openLink(saved.invite, 'invite') : undefined
    }
    catch {
      return fail('That invite has expired or was already used. Ask for a new one.')
    }
    const email = invite?.email ?? profile.email
    if (!email)
      return fail(`Your ${provider.name} account has no verified email address`)
    if (one('SELECT 1 FROM users WHERE email = ?', email))
      return fail(`An account with your email address exists. Sign in with its password, then connect ${provider.name} in Settings → Security.`)
    const first = !one(`SELECT 1 FROM users WHERE kind = 'user' LIMIT 1`)
    if (!first && !invite && event.context.site.registration !== 'open')
      return fail(`Registration is closed. Ask an admin for an invite or an account, then connect ${provider.name} to it in Settings → Security.`)
    userId = transaction(() => {
      if (invite)
        markLinkUsed(invite.id)
      const id = insert('INSERT INTO users (name, full_name, email, is_admin) VALUES (?, ?, ?, ?)', freeName(profile.login || email.split('@')[0]!), profile.name.slice(0, 100), email, first || invite?.isAdmin ? 1 : 0)
      run('INSERT INTO user_identities (provider, subject, user_id, login) VALUES (?, ?, ?, ?)', provider.key, profile.subject, id, profile.login)
      return id
    })
  }
  if (one('SELECT 1 FROM users WHERE id = ? AND totp_enabled_at IS NOT NULL', userId)) {
    awaitCode(event, userId)
    return sendRedirect(event, `/login?code=1&next=${encodeURIComponent(saved.next)}`)
  }
  startSession(event, userId)
  return sendRedirect(event, saved.next)
})
