import type { AuthenticationResponseJSON, AuthenticatorTransport, RegistrationResponseJSON } from '@simplewebauthn/server'
import type { H3Event } from 'h3'
import type { SessionUser } from '#shared/types/site'

// Passkeys (WebAuthn) through SimpleWebAuthn: added in Settings → Security, then a sign-in with no password. The
// device checks its owner (PIN, fingerprint, face): user verification is required, so a passkey is both factors and
// skips the two-factor code, as on GitHub. The relying party is the address the site is opened at (its host name):
// a passkey made on one address doesn't sign in on another.
//
// The challenge waits in a signed cookie for five minutes (sign.ts), so whichever worker answers can check it.
// ponytail: not single-use within those minutes; authenticators with a counter still refuse a replay. A table of used
// challenges if that ever matters.

const COOKIE = 'passkey_challenge'

/** Loaded with the first passkey: its certificate parsers would sit in the memory of every start. */
const webauthn = () => import('@simplewebauthn/server')

function relyingParty(event: H3Event) {
  const url = getRequestURL(event, { xForwardedHost: true, xForwardedProto: true })
  return { id: url.hostname, origin: url.origin }
}

function keepChallenge(event: H3Event, challenge: string) {
  setCookie(event, COOKIE, signToken(`passkey:${challenge}`, 300), { httpOnly: true, sameSite: 'strict', path: '/api', maxAge: 300, secure: isHttps(event) })
}

function takeChallenge(event: H3Event) {
  const what = readToken(getCookie(event, COOKIE) ?? '')
  deleteCookie(event, COOKIE, { path: '/api' })
  if (!what?.startsWith('passkey:'))
    throw createError({ statusCode: 400, message: t('That took too long: try again') })
  return what.slice(8)
}

interface PasskeyRow { id: number, userId: number, credentialId: string, publicKey: Uint8Array, counter: number, transports: string }

/** What the browser needs to make a passkey for `user` (navigator.credentials.create). */
export async function registrationOptions(event: H3Event, user: SessionUser) {
  const rp = relyingParty(event)
  const options = await (await webauthn()).generateRegistrationOptions({
    rpName: event.context.site.name,
    rpID: rp.id,
    userName: user.name,
    userDisplayName: user.fullName || user.name,
    userID: new TextEncoder().encode(`kova:${user.id}`),
    attestationType: 'none',
    // One per device: the ones already there aren't offered again.
    excludeCredentials: all<{ credentialId: string, transports: string }>('SELECT credential_id AS credentialId, transports FROM passkeys WHERE user_id = ?', user.id)
      .map(p => ({ id: p.credentialId, transports: JSON.parse(p.transports) as AuthenticatorTransport[] })),
    authenticatorSelection: { residentKey: 'required', userVerification: 'required' },
  })
  keepChallenge(event, options.challenge)
  return options
}

/** Checks what the browser made and keeps it as one of the user's passkeys. */
export async function addPasskey(event: H3Event, user: SessionUser, response: RegistrationResponseJSON, name: string) {
  const rp = relyingParty(event)
  const result = await (await webauthn()).verifyRegistrationResponse({ response, expectedChallenge: takeChallenge(event), expectedOrigin: rp.origin, expectedRPID: rp.id, requireUserVerification: true }).catch(() => undefined)
  if (!result?.verified)
    throw createError({ statusCode: 400, message: t('The passkey couldn\'t be checked: try again') })
  const { credential, credentialBackedUp } = result.registrationInfo
  if (one('SELECT 1 FROM passkeys WHERE credential_id = ?', credential.id))
    throw createError({ statusCode: 409, message: t('This passkey is added already') })
  const id = insert(
    'INSERT INTO passkeys (user_id, credential_id, public_key, counter, transports, name, backed_up) VALUES (?, ?, ?, ?, ?, ?, ?)',
    user.id,
    credential.id,
    credential.publicKey,
    credential.counter,
    JSON.stringify(credential.transports ?? []),
    name,
    Number(credentialBackedUp),
  )
  audit(event, 'auth.passkey_added', userTarget(user), { name })
  return id
}

/** What the browser needs to sign in with any passkey for this site (discoverable: no name typed first). */
export async function authenticationOptions(event: H3Event) {
  const options = await (await webauthn()).generateAuthenticationOptions({ rpID: relyingParty(event).id, userVerification: 'required' })
  keepChallenge(event, options.challenge)
  return options
}

/** The account a passkey sign-in is for, once its signature checks out; throws otherwise. */
export async function passkeySignIn(event: H3Event, response: AuthenticationResponseJSON) {
  const challenge = takeChallenge(event)
  const passkey = one<PasskeyRow>(
    `SELECT id, user_id AS userId, credential_id AS credentialId, public_key AS publicKey, counter, transports FROM passkeys WHERE credential_id = ?`,
    response.id,
  )
  const refuse = (userId?: number) => {
    const name = userId ? one<{ name: string }>('SELECT name FROM users WHERE id = ?', userId)?.name : undefined
    audit(event, 'auth.login_failed', name ? userTarget({ id: userId!, name }) : undefined, { login: name ?? '', reason: 'passkey' }, { id: null, name: null })
    throw createError({ statusCode: 401, message: t('This passkey isn\'t one of this site\'s: sign in with your password and add it in Settings → Security') })
  }
  if (!passkey)
    return refuse()
  const rp = relyingParty(event)
  const result = await (await webauthn()).verifyAuthenticationResponse({
    response,
    expectedChallenge: challenge,
    expectedOrigin: rp.origin,
    expectedRPID: rp.id,
    credential: { id: passkey.credentialId, publicKey: new Uint8Array(passkey.publicKey), counter: passkey.counter, transports: JSON.parse(passkey.transports) },
    requireUserVerification: true,
  }).catch(() => undefined)
  if (!result?.verified)
    return refuse(passkey.userId)
  run('UPDATE passkeys SET counter = ?, last_used_at = ? WHERE id = ?', result.authenticationInfo.newCounter, now(), passkey.id)
  return passkey.userId
}

/** A user's passkeys, for Settings → Security. */
export function listPasskeys(userId: number) {
  return all<{ id: number, name: string, backedUp: number, createdAt: string, lastUsedAt: string | null }>(
    'SELECT id, name, backed_up AS backedUp, created_at AS createdAt, last_used_at AS lastUsedAt FROM passkeys WHERE user_id = ? ORDER BY id',
    userId,
  ).map(p => ({ ...p, backedUp: !!p.backedUp }))
}

/** A name for a new passkey when none is given: the browser and system it was made on (their user agent). */
export function deviceName(userAgent: string) {
  const browser = /Edg\//.test(userAgent) ? 'Edge' : /Firefox\//.test(userAgent) ? 'Firefox' : /Chrome\//.test(userAgent) ? 'Chrome' : /Safari\//.test(userAgent) ? 'Safari' : ''
  const system = /iPhone|iPad/.test(userAgent) ? 'iOS' : /Android/.test(userAgent) ? 'Android' : /Mac OS X/.test(userAgent) ? 'macOS' : /Windows/.test(userAgent) ? 'Windows' : /Linux/.test(userAgent) ? 'Linux' : ''
  return [browser, system].filter(Boolean).join(', ') || 'Passkey'
}
