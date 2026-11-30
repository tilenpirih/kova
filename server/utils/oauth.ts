import type { H3Event } from 'h3'
import { createHash, randomBytes } from 'node:crypto'

// Signing in with another account: GitHub (OAuth), Google, or any OpenID Connect provider (GitLab, Microsoft Entra,
// Keycloak, Authentik …). Each site registers its own app with the provider and gives this server the app's id and
// secret (NUXT_OAUTH_*), as with Gitea and Forgejo. An account links to their identity there (user_identities).

export const isHttps = (event: H3Event) => getRequestURL(event, { xForwardedProto: true }).protocol === 'https:'

/** Someone as a provider knows them. */
export interface Profile {
  /** Their id there, which links them to an account here. */
  subject: string
  /** Only one the provider says is verified. */
  email: string | null
  /** A username to start from, and their full name. */
  login: string
  name: string
}

export interface Provider {
  /** In URLs: github, google, oidc. */
  id: string
  /** On buttons. */
  name: string
  /** What an identity is stored under: 'github', or the OpenID issuer (a new issuer's subjects aren't the old one's). */
  key: string
  clientId: string
  clientSecret: string
  issuer?: string
}

/** The providers this server has an app for. */
export function oauthProviders(): Provider[] {
  const c = useRuntimeConfig().oauth
  const list: Provider[] = []
  if (c.githubId && c.githubSecret)
    list.push({ id: 'github', name: 'GitHub', key: 'github', clientId: c.githubId, clientSecret: c.githubSecret })
  if (c.googleId && c.googleSecret)
    list.push({ id: 'google', name: 'Google', key: 'https://accounts.google.com', clientId: c.googleId, clientSecret: c.googleSecret, issuer: 'https://accounts.google.com' })
  if (c.oidcIssuer && c.oidcId && c.oidcSecret) {
    const issuer = c.oidcIssuer.replace(/\/$/, '')
    list.push({ id: 'oidc', name: c.oidcName || 'single sign-on', key: issuer, clientId: c.oidcId, clientSecret: c.oidcSecret, issuer })
  }
  return list
}

export function oauthProvider(id: string) {
  const provider = oauthProviders().find(p => p.id === id)
  if (!provider)
    throw createError({ statusCode: 404, statusMessage: 'No such sign-in provider' })
  return provider
}

/** Where the provider sends people back: registered with it as the app's redirect (callback) URL. */
export const callbackUrl = (p: Provider) => `${siteUrl()}/api/auth/oauth/${p.id}/callback`

interface Endpoints { authorize: string, token: string, userinfo: string }
const GITHUB: Endpoints = { authorize: 'https://github.com/login/oauth/authorize', token: 'https://github.com/login/oauth/access_token', userinfo: 'https://api.github.com/user' }
// The issuer's discovery document, once per process.
const discovered = new Map<string, Promise<Endpoints>>()

async function endpoints(p: Provider): Promise<Endpoints> {
  if (!p.issuer)
    return GITHUB
  let found = discovered.get(p.issuer)
  if (!found) {
    found = getJson<{ authorization_endpoint: string, token_endpoint: string, userinfo_endpoint: string }>(`${p.issuer}/.well-known/openid-configuration`)
      .then(d => ({ authorize: d.authorization_endpoint, token: d.token_endpoint, userinfo: d.userinfo_endpoint }))
    discovered.set(p.issuer, found)
    found.catch(() => discovered.delete(p.issuer!))
  }
  return found
}

// The providers are the admin's choice (env), so internal ones (a company's Keycloak) are fine: no isPublicHost.
async function getJson<T>(url: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: { 'accept': 'application/json', 'user-agent': 'self-hosted-git', ...init.headers },
    signal: AbortSignal.timeout(10_000),
  })
  if (!res.ok)
    throw new Error(`${new URL(url).host} answered ${res.status}`)
  return await res.json() as T
}

/** The provider's sign-in page, with a state and PKCE challenge that the callback checks against `state`. */
export async function authorizeUrl(p: Provider, state: string, verifier: string) {
  const url = new URL((await endpoints(p)).authorize)
  url.search = new URLSearchParams({
    client_id: p.clientId,
    redirect_uri: callbackUrl(p),
    response_type: 'code',
    scope: p.issuer ? 'openid email profile' : 'read:user user:email',
    state,
    code_challenge: createHash('sha256').update(verifier).digest('base64url'),
    code_challenge_method: 'S256',
  }).toString()
  return url.toString()
}

/** The code the provider sent back, traded for who they are. */
export async function oauthProfile(p: Provider, code: string, verifier: string): Promise<Profile> {
  const ends = await endpoints(p)
  const token = await getJson<{ access_token?: string, error?: string, error_description?: string }>(ends.token, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'authorization_code', code, redirect_uri: callbackUrl(p), client_id: p.clientId, client_secret: p.clientSecret, code_verifier: verifier }),
  })
  if (!token.access_token)
    throw new Error(token.error_description || token.error || 'No access token')
  const auth = { authorization: `Bearer ${token.access_token}` }
  if (p.issuer) {
    const u = await getJson<{ sub: string, email?: string, email_verified?: boolean | string, name?: string, preferred_username?: string, nickname?: string }>(ends.userinfo, { headers: auth })
    // Providers that don't say (Microsoft) vouch for it as the admin's own directory.
    const verified = u.email_verified !== false && u.email_verified !== 'false'
    return { subject: u.sub, email: verified ? u.email ?? null : null, login: u.preferred_username || u.nickname || u.email?.split('@')[0] || '', name: u.name ?? '' }
  }
  const u = await getJson<{ id: number, login: string, name: string | null }>(ends.userinfo, { headers: auth })
  const emails = await getJson<{ email: string, primary: boolean, verified: boolean }[]>('https://api.github.com/user/emails', { headers: auth })
  const email = emails.find(e => e.primary && e.verified) ?? emails.find(e => e.verified)
  return { subject: String(u.id), email: email?.email ?? null, login: u.login, name: u.name ?? '' }
}

/** A free username from what the provider calls them: as is, or with -2, -3 … */
export function freeName(login: string) {
  const base = login.normalize('NFKD').replace(/[^\w.-]/g, '-').replace(/^[.-]+|[.-]+$/g, '').slice(0, 34) || 'user'
  for (let n = 1; n < 1000; n++) {
    const name = n === 1 ? base : `${base}-${n}`
    try {
      assertFreeName(name)
      return name
    }
    catch {}
  }
  throw createError({ statusCode: 409, statusMessage: 'No free username' })
}

// People who passed the provider but still owe their two-factor code: by a token in a cookie, for 10 minutes.
// ponytail: in memory, so a restart in between asks them to start again; fine for one process.
const awaitingCode = new Map<string, { userId: number, expires: number }>()
const CODE_COOKIE = 'oauth_code'

export function awaitCode(event: H3Event, userId: number) {
  const token = randomBytes(24).toString('base64url')
  for (const [t, w] of awaitingCode) {
    if (w.expires < Date.now())
      awaitingCode.delete(t)
  }
  awaitingCode.set(token, { userId, expires: Date.now() + 600_000 })
  setCookie(event, CODE_COOKIE, token, { httpOnly: true, sameSite: 'lax', path: '/api/auth', maxAge: 600, secure: isHttps(event) })
}

/** Who is waiting to give their code, if anyone; `done` forgets them. */
export function awaitingUser(event: H3Event, done = false) {
  const token = getCookie(event, CODE_COOKIE) ?? ''
  const waiting = awaitingCode.get(token)
  if (done) {
    awaitingCode.delete(token)
    deleteCookie(event, CODE_COOKIE, { path: '/api/auth' })
  }
  return waiting && waiting.expires > Date.now() ? waiting.userId : undefined
}
