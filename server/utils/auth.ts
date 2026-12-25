import type { H3Event } from 'h3'
import type { SessionUser, Site, TokenScope } from '#shared/types/site'
import { Buffer } from 'node:buffer'
import { randomBytes } from 'node:crypto'

declare module 'h3' {
  interface H3EventContext {
    /** Set by server/middleware/context.ts from the session cookie. */
    user?: SessionUser
    /** Signed in, but the site asks for two-factor sign-in and it isn't set up: no `user` anywhere but in its set-up. */
    halfUser?: SessionUser
    /** The session's row id, to mark "this device" in the list of sessions. */
    sessionId?: number
    site: Site
    /** A CI job's token (GITHUB_TOKEN) in Authorization: the job and its repo, while it runs (server/utils/actions.ts). */
    ciJob?: { id: number, repoId: number, untrusted: number }
    /** The language to answer in (server/utils/i18n.ts requestLocale). */
    locale?: string
  }
}

const COOKIE = 'session'
const TTL_DAYS = 30
// When a session was last used is written at most this often, not on every request.
const TOUCH_AFTER_MS = 5 * 60_000

export const USER_COLUMNS = `
  u.id, u.name, u.full_name AS fullName, u.email, u.is_admin AS isAdmin, u.timezone, u.date_format AS dateFormat,
  u.time_format AS timeFormat, u.email_notifications AS emailNotifications, u.theme, u.locale`
type UserRow = Omit<SessionUser, 'isAdmin' | 'emailNotifications'> & { isAdmin: number, emailNotifications: number }
const toUser = ({ isAdmin, emailNotifications, ...row }: UserRow): SessionUser => ({ ...row, isAdmin: !!isAdmin, emailNotifications: !!emailNotifications })

/** A user as a session has them, by id (for git over SSH, signed in by a key); not one whose account is off. */
export function userById(id: number) {
  const row = one<UserRow>(`SELECT ${USER_COLUMNS} FROM users u WHERE u.id = ? AND u.kind = 'user' AND u.disabled_at IS NULL`, id)
  return row && toUser(row)
}

/** Whether an account signs in with a code from an app too. */
export const hasTwoFactor = (userId: number) => !!one('SELECT 1 FROM users WHERE id = ? AND totp_enabled_at IS NOT NULL', userId)

/** Whether the site asks two-factor sign-in of someone who hasn't set it up. */
export function lacksTwoFactor(user: Pick<SessionUser, 'id' | 'isAdmin'>) {
  const { twoFactor } = getSite()
  return (twoFactor === 'everyone' || (twoFactor === 'admins' && user.isAdmin)) && !hasTwoFactor(user.id)
}

export function sessionUser(event: H3Event) {
  const token = getCookie(event, COOKIE)
  const row = token && one<UserRow & { sessionId: number, lastSeenAt: string | null }>(
    `SELECT ${USER_COLUMNS}, s.rowid AS sessionId, s.last_seen_at AS lastSeenAt FROM sessions s JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = ? AND s.expires_at > ? AND u.disabled_at IS NULL`,
    hashToken(token),
    now(),
  )
  if (!row)
    return undefined
  const { sessionId, lastSeenAt, ...user } = row
  if (!lastSeenAt || Date.now() - Date.parse(lastSeenAt) > TOUCH_AFTER_MS)
    run('UPDATE sessions SET last_seen_at = ?, ip = ? WHERE rowid = ?', now(), clientIp(event), sessionId)
  event.context.sessionId = sessionId
  return toUser(user)
}

/** A new session for `userId`, its token's hash; `method` (password, github, ldap …) marks it a sign-in in the audit log. */
export function startSession(event: H3Event, userId: number, method?: string) {
  const token = randomBytes(32).toString('base64url')
  const tokenHash = hashToken(token)
  const expires = new Date(Date.now() + TTL_DAYS * 86_400_000)
  run('DELETE FROM sessions WHERE expires_at < ?', now())
  run(
    'INSERT INTO sessions (token_hash, user_id, expires_at, created_at, confirmed_at, last_seen_at, user_agent, ip) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    tokenHash,
    userId,
    expires.toISOString(),
    now(),
    now(),
    now(),
    (getHeader(event, 'user-agent') ?? '').slice(0, 300),
    clientIp(event),
  )
  // Secure only over https: a LAN install on plain http must still be able to sign in.
  const secure = getRequestURL(event, { xForwardedProto: true }).protocol === 'https:'
  setCookie(event, COOKIE, token, { httpOnly: true, sameSite: 'lax', path: '/', expires, secure })
  if (method) {
    const name = one<{ name: string }>('SELECT name FROM users WHERE id = ?', userId)?.name ?? null
    audit(event, 'auth.login', { type: 'user', id: userId, name }, { method }, { id: userId, name })
  }
  return tokenHash
}

/** A sign-in that failed, on the account it was for when there is one (its owner sees it in their security log). */
export function auditFailedSignIn(event: H3Event, login: string, reason: 'password' | 'code' | 'disabled' | 'passkey' | 'ldap') {
  const user = one<{ id: number, name: string }>(`SELECT id, name FROM users WHERE kind = 'user' AND (name = ? OR email = ?)`, login, login)
  audit(event, 'auth.login_failed', user ? userTarget(user) : undefined, { login: login.slice(0, 200), reason }, { id: null, name: null })
}

export function endSession(event: H3Event) {
  const token = getCookie(event, COOKIE)
  if (token)
    run('DELETE FROM sessions WHERE token_hash = ?', hashToken(token))
  deleteCookie(event, COOKIE, { path: '/' })
}

type SignInRow = UserRow & { passwordHash: string | null, totp: string | null, disabled: string | null }
const SIGN_IN_COLUMNS = `${USER_COLUMNS}, u.password_hash AS passwordHash, u.totp_enabled_at AS totp, u.disabled_at AS disabled`
function signInAccount({ passwordHash: _, totp, disabled, ...user }: SignInRow) {
  return { user: toUser(user), totp: !!totp, disabled: !!disabled }
}

/**
 * A user by name or email with the password they typed; undefined when either is wrong (in the same time). `disabled`:
 * right, but the account is turned off.
 */
export async function checkPassword(login: string, password: string) {
  const row = one<SignInRow>(`SELECT ${SIGN_IN_COLUMNS} FROM users u WHERE u.kind = 'user' AND (u.name = ? OR u.email = ?)`, login, login)
  if (!await verifyPassword(password, row?.passwordHash))
    return
  return signInAccount(row!)
}

/**
 * checkPassword, then the directory when LDAP is set up (ldap.ts), whose people get an account at their first sign-in.
 * `method` says which one it was. Throws when the directory can't be reached.
 */
export async function checkCredentials(event: H3Event, login: string, password: string) {
  const local = await checkPassword(login, password)
  if (local)
    return { ...local, method: 'password' }
  const person = await ldapCheck(login, password)
  if (!person)
    return
  const row = one<SignInRow>(`SELECT ${SIGN_IN_COLUMNS} FROM users u WHERE u.id = ?`, ldapAccount(event, person))!
  return { ...signInAccount(row), method: LDAP }
}

const ACCOUNT = /^\/api\/(?:auth|me)(?:\/|$)/
const TIMER = /^\/api\/me\/timer\/*$/
const TOKENS = /\/tokens\/*$/

/**
 * Whose token this is, if `login` (Basic auth's) is theirs too; undefined for none, null for one that has expired. One
 * that may not do everything is held to it here, before any endpoint: what changes something says so by its method.
 * git and Git LFS don't (a fetch is a POST): they ask accessTo, which knows `readOnly`. An assistant's calls (MCP) each
 * come through here on their own.
 */
function tokenUser(event: H3Event, token: string, login?: string) {
  const row = one<UserRow & { tokenId: number, scope: TokenScope, expiresAt: string | null }>(
    `SELECT ${USER_COLUMNS}, t.id AS tokenId, t.scope, t.expires_at AS expiresAt FROM tokens t JOIN users u ON u.id = t.user_id
     WHERE t.token_hash = ? AND u.disabled_at IS NULL ${login === undefined ? '' : 'AND (u.name = ? OR u.email = ?)'}`,
    hashToken(token),
    ...login === undefined ? [] : [login, login],
  )
  if (!row)
    return
  const { tokenId, scope, expiresAt, ...user } = row
  const path = event.path.split('?')[0]!
  const api = path.startsWith('/api/')
  if (expiresAt && expiresAt <= now()) {
    // A public repo still clones with it, and git asks for another where it needs one.
    if (api)
      throw createError({ statusCode: 401, message: t('This access token has expired') })
    return null
  }
  run('UPDATE tokens SET last_used_at = ? WHERE id = ?', now(), tokenId)
  if (scope === 'all')
    return toUser(user)
  if (!['GET', 'HEAD'].includes(event.method) && path !== '/api/mcp' && (api || !path.includes('.git/'))) {
    if (scope === 'read')
      throw createError({ statusCode: 403, message: t('This access token can only read') })
    if ((ACCOUNT.test(path) && !TIMER.test(path)) || TOKENS.test(path))
      throw createError({ statusCode: 403, message: t('This access token can\'t change your account or make other tokens') })
  }
  return { ...toUser(user), isAdmin: false, readOnly: scope === 'read' }
}

/**
 * Basic auth, for git over HTTP and API clients: a personal access token, or the password of an account without
 * two-factor sign-in (those have to use a token). Or a token alone, as Bearer.
 */
export async function basicAuthUser(event: H3Event) {
  const header = getHeader(event, 'authorization')
  // API clients: "Bearer <token>" or GitHub's "token <token>", a personal access token alone.
  const bare = /^(?:Bearer|token) (\S+)$/i.exec(header ?? '')?.[1]
  // Only wrong tokens count towards the limit: a token is too long to guess, and an AI assistant (MCP) or a CI with a
  // good one makes many calls. Passwords count on every try.
  // A CI job's token: no one's account, access to its own repo only (the git endpoints check that).
  // Schemes are case-insensitive (RFC 7235): actions/checkout sends "basic".
  const basic = /^Basic (\S+)$/i.exec(header ?? '')?.[1]
  const decoded = basic ? Buffer.from(basic, 'base64').toString() : ''
  const presented = bare ?? decoded.replace(/^[^:]*:/, '')
  const ciJob = presented.length === 40 && /^[0-9a-f]+$/.test(presented) ? jobByToken(presented) : undefined
  if (ciJob) {
    event.context.ciJob = ciJob
    return
  }
  if (bare) {
    const user = tokenUser(event, bare)
    if (user === undefined)
      rateLimit(event, `basic:${clientIp(event)}`, 60, 5)
    return user ?? undefined
  }
  if (!basic)
    return
  const login = decoded.slice(0, decoded.indexOf(':'))
  const secret = decoded.slice(login.length + 1)
  const byToken = tokenUser(event, secret, login)
  if (byToken !== undefined)
    return byToken ?? undefined
  rateLimit(event, `basic:${clientIp(event)}`, 60, 5)
  const checked = await checkCredentials(event, login, secret).catch((e: Error) => {
    console.error(`LDAP: ${e.message}`)
    return undefined
  })
  return checked && !checked.totp && !checked.disabled && !lacksTwoFactor(checked.user) ? checked.user : undefined
}

export function requireUser(event: H3Event) {
  if (!event.context.user)
    throw createError({ statusCode: 401, message: t('Sign in first') })
  return event.context.user
}

export function requireAdmin(event: H3Event) {
  const user = requireUser(event)
  if (!user.isAdmin)
    throw createError({ statusCode: 403, message: t('Only site admins can do this') })
  return user
}

// Names that are pages or routes of their own (/login, /admin, /api …), so no user or organization can take them.
const RESERVED = new Set(['admin', 'api', 'assets', 'avatars', 'compare', 'snippets', 'explore', 'time', 'help', 'invite', 'issues', 'login', 'reset', 'logout', 'new', 'notifications', 'org', 'orgs', 'pulls', 'register', 'repo', 'repos', 'settings', 'site', 'user', 'users', '_nuxt', 'favicon.ico', 'robots.txt', 'sw.js', 'offline.html', 'twirp'])

/** Throws unless `name` can be a new user's or organization's. */
export function assertFreeName(name: string) {
  if (RESERVED.has(name.toLowerCase()) || name.toLowerCase().endsWith('.git'))
    throw createError({ statusCode: 400, message: t('"{name}" is reserved', { name }) })
  if (one('SELECT 1 FROM users WHERE name = ?', name))
    throw createError({ statusCode: 409, message: t('"{name}" is taken', { name }) })
}
