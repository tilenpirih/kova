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
  const state = randomBytes(16).toString('base64url')
  const verifier = randomBytes(32).toString('base64url')
  let url: string
  try {
    url = await authorizeUrl(provider, state, verifier)
  }
  catch (e) {
    return sendRedirect(event, `/login?error=${encodeURIComponent(`${provider.name} can't be reached: ${(e as Error).message}`)}`)
  }
  setCookie(event, 'oauth_state', JSON.stringify({
    provider: provider.id,
    state,
    verifier,
    // Only a path on this site.
    next: next.startsWith('/') && !next.startsWith('//') ? next : '/',
    link: query.link === '1',
    // An invite being taken up with this account (links.ts).
    invite: typeof query.invite === 'string' ? query.invite : undefined,
  }), { httpOnly: true, sameSite: 'lax', path: '/api/auth/oauth', maxAge: 600, secure: isHttps(event) })
  return sendRedirect(event, url)
})
