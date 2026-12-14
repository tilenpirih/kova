/** Your accounts elsewhere that sign you in here, the providers you could connect, and whether you have a password. */
export default defineEventHandler(event => {
  const user = requireUser(event)
  const providers = oauthProviders()
  const identities = all<{ provider: string, login: string, createdAt: string }>(
    'SELECT provider, login, created_at AS createdAt FROM user_identities WHERE user_id = ? ORDER BY created_at',
    user.id,
  )
  return {
    hasPassword: !!one('SELECT 1 FROM users WHERE id = ? AND password_hash IS NOT NULL', user.id),
    identities: identities.map(i => ({ ...i, name: i.provider === LDAP ? 'LDAP' : providers.find(p => p.key === i.provider)?.name ?? i.provider })),
    providers: providers.filter(p => !identities.some(i => i.provider === p.key)).map(p => ({ id: p.id, name: p.name })),
  }
})
