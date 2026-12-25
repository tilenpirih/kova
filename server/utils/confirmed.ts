import type { H3Event } from 'h3'

// Is it still them? Another way into an account, or another address for its password links, takes the password again
// when it was last given over an hour ago: a browser left open, or an access token that leaked, isn't enough to make
// someone's account another's. The page asks for it (withPassword, app/utils/confirm.ts).

const HOUR = 3_600_000

/** Why this request may not change how its person signs in; nothing if it may. */
export function unconfirmed(event: H3Event) {
  const user = requireUser(event)
  const session = one<{ at: string | null }>('SELECT confirmed_at AS at FROM sessions WHERE rowid = ?', event.context.sessionId ?? 0)
  if (!session)
    return createError({ statusCode: 403, message: t('An access token can\'t change how you sign in: do it in the browser') })
  if (session.at && Date.now() - Date.parse(session.at) < HOUR)
    return
  // ponytail: who has no password here (a passkey or GitHub alone) isn't asked; signing in there again could stand in.
  if (one('SELECT 1 FROM users WHERE id = ? AND password_hash IS NOT NULL UNION ALL SELECT 1 FROM user_identities WHERE user_id = ? AND provider = ?', user.id, user.id, LDAP))
    return createError({ statusCode: 403, message: t('Type your password again first'), data: { confirm: true } })
}

/** The signed-in user, who gave their password within the hour; else a 403 whose `data.confirm` has the page ask. */
export function requireConfirmed(event: H3Event) {
  const refused = unconfirmed(event)
  if (refused)
    throw refused
  return requireUser(event)
}
