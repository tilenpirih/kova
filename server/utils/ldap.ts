import type { H3Event } from 'h3'

// Signing in with a directory's username and password (OpenLDAP, Active Directory, FreeIPA …), as Gitea's "LDAP via
// BindDN": a service account (NUXT_LDAP_BIND_DN, or none) finds the person, then their own password binds as them.
// Kova keeps no copy of it. Their first sign-in makes their account here, sign-up open or not (the directory is the list
// of who may: narrow it in NUXT_LDAP_FILTER), linked in user_identities ('ldap', their username there).
// ponytail: someone taken out of the directory keeps the sessions and tokens they have; turn them off in Site
// administration too. A sync on a timer, as Gitea's, if that's ever too much to remember.

export const LDAP = 'ldap'

export function ldapConfig() {
  const c = useRuntimeConfig().ldap
  return c.url && c.base ? c : undefined
}

export interface LdapPerson { subject: string, login: string, email: string | null, name: string }

/**
 * Who the directory says `login` is, if `password` is theirs; undefined when either is wrong or the login matches more
 * than one entry. Throws when the directory can't be reached or the service account can't search.
 */
export async function ldapCheck(login: string, password: string): Promise<LdapPerson | undefined> {
  const c = ldapConfig()
  // An empty password is an unauthenticated bind, which servers accept as anonymous: never a sign-in.
  if (!c || !login || !password)
    return
  // Loaded here, on the first LDAP sign-in: 12 MB and 10 ms at every start otherwise, LDAP on or off.
  const { Client, Filter, InvalidCredentialsError, SizeLimitExceededError } = await import('ldapts')
  const client = new Client({ url: c.url, timeout: 10_000, connectTimeout: 5_000 })
  try {
    if (c.startTls)
      await client.startTLS({ host: new URL(c.url).hostname })
    if (c.bindDn)
      await client.bind(c.bindDn, c.bindPassword)
    const { searchEntries } = await client.search(c.base, {
      scope: 'sub',
      filter: c.filter.replaceAll('{login}', Filter.escape(login)),
      attributes: [c.usernameAttribute, c.emailAttribute, c.nameAttribute],
      sizeLimit: 2,
    }).catch(e => {
      if (e instanceof SizeLimitExceededError)
        return { searchEntries: [] }
      throw e
    })
    if (searchEntries.length !== 1)
      return
    const entry = searchEntries[0]!
    try {
      await client.bind(entry.dn, password)
    }
    catch (e) {
      if (e instanceof InvalidCredentialsError)
        return
      throw e
    }
    // Attribute names come back as the server spells them (AD: sAMAccountName), so compare them case-blind.
    const value = (name: string) => {
      const key = Object.keys(entry).find(k => k.toLowerCase() === name.toLowerCase())
      const v = key ? entry[key] : undefined
      return String((Array.isArray(v) ? v[0] : v) ?? '').trim()
    }
    const username = value(c.usernameAttribute) || login
    return { subject: username.toLowerCase(), login: username, email: value(c.emailAttribute) || null, name: value(c.nameAttribute) }
  }
  finally {
    await client.unbind().catch(() => {})
  }
}

/**
 * The account a directory sign-in is for: the one linked to them, else the one with their email address (the
 * directory is the admin's own, so its addresses are trusted, as GitLab does), else a new one.
 */
export function ldapAccount(event: H3Event, person: LdapPerson) {
  const linked = one<{ userId: number }>('SELECT user_id AS userId FROM user_identities WHERE provider = ? AND subject = ?', LDAP, person.subject)
  if (linked)
    return linked.userId
  const same = person.email ? one<{ id: number }>(`SELECT id FROM users WHERE kind = 'user' AND email = ?`, person.email) : undefined
  if (same) {
    run('INSERT INTO user_identities (provider, subject, user_id, login) VALUES (?, ?, ?, ?)', LDAP, person.subject, same.id, person.login)
    return same.id
  }
  const id = transaction(() => {
    const first = !one(`SELECT 1 FROM users WHERE kind = 'user' LIMIT 1`)
    const id = insert('INSERT INTO users (name, full_name, email, is_admin) VALUES (?, ?, ?, ?)', freeName(person.login), person.name.slice(0, 100), person.email, first ? 1 : 0)
    run('INSERT INTO user_identities (provider, subject, user_id, login) VALUES (?, ?, ?, ?)', LDAP, person.subject, id, person.login)
    return id
  })
  audit(event, 'user.created', { type: 'user', id, name: one<{ name: string }>('SELECT name FROM users WHERE id = ?', id)!.name }, { via: LDAP })
  return id
}

/** Whether `password` is the directory's one for the person linked to `userId`: it confirms a change, as a password does. */
export async function ldapConfirms(userId: number, password: string) {
  const linked = one<{ subject: string, login: string }>('SELECT subject, login FROM user_identities WHERE provider = ? AND user_id = ?', LDAP, userId)
  return !!linked && (await ldapCheck(linked.login, password).catch(() => undefined))?.subject === linked.subject
}
