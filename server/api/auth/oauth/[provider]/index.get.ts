import { randomBytes } from 'node:crypto'

/**
 * Off to the provider's sign-in page. ?next=<path> to come back to; ?link=1 connects it to the signed-in account;
 * ?invite=<token> takes up an invite with it.
 */
export default defineEventHandler(async event => {
  rateLimit(event, `oauth:${clientIp(event)}`, 30, 15)
  const provider = oauthProvider(getRouterParam(event, 'provider') ?? '')
  const query = getQuery(event)
  const next = String(query.next ?? '')
  const refused = query.link === '1' && unconfirmed(event)
  if (refused)
    return sendRedirect(event, `/settings?tab=security&error=${encodeURIComponent(refused.message)}`)
  const state = randomBytes(16).toString('base64url')
  const verifier = randomBytes(32).toString('base64url')
  let url: string
  try {
    url = await authorizeUrl(provider, state, verifier)
  }
  catch (e) {
    return sendRedirect(event, `/login?error=${encodeURIComponent(t('{provider} can\'t be reached: {message}', { provider: provider.name, message: (e as Error).message }))}`)
  }
  setCookie(event, 'oauth_state', JSON.stringify({
    provider: provider.id,
    state,
    verifier,
    next: localPath(next),
    link: query.link === '1',
    // An invite being taken up with this account (links.ts).
    invite: typeof query.invite === 'string' ? query.invite : undefined,
  }), { httpOnly: true, sameSite: 'lax', path: '/api/auth/oauth', maxAge: 600, secure: isHttps(event) })
  return sendRedirect(event, url)
})
