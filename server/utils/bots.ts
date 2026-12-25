import type { Access } from '#shared/types/git'

// Access tokens and deploy keys of an organization or a repo (migration 36): each one a bot, an account with that token
// (HTTP) or SSH key alone, and a role there through repo_access. Made and revoked by the organization's owners or the
// repo's admins.

export type BotScope = { orgId: number } | { repoId: number }

const where = (scope: BotScope) => 'orgId' in scope ? ['b.org_id = ?', scope.orgId] as const : ['b.repo_id = ?', scope.repoId] as const

/** A scope's tokens: who (the bot's name and its token's), its role, when made and last used, by whom. */
export function botsOf(scope: BotScope) {
  const [sql, id] = where(scope)
  return all<{ id: number, login: string, name: string, role: Access, createdAt: string, lastUsedAt: string | null, expiresAt: string | null, createdBy: string | null, fingerprint: string | null }>(
    `SELECT u.id, u.name AS login, u.full_name AS name, b.role, u.created_at AS createdAt, coalesce(max(t.last_used_at), max(k.last_used_at)) AS lastUsedAt, max(t.expires_at) AS expiresAt, c.name AS createdBy,
       k.fingerprint
     FROM bots b JOIN users u ON u.id = b.user_id LEFT JOIN tokens t ON t.user_id = u.id LEFT JOIN ssh_keys k ON k.user_id = u.id LEFT JOIN users c ON c.id = b.created_by
     WHERE ${sql} AND u.disabled_at IS NULL GROUP BY u.id ORDER BY u.created_at DESC`,
    id,
  )
}

/**
 * A new token: its bot (named after where it's for and what, `acme-site-deploy`) and the token, shown once. With a
 * public key (a deploy key) that is what it signs in with, over SSH, and there's no token.
 */
export function createBot(scope: BotScope, base: string, name: string, role: Access, createdBy: number, { publicKey, expiresAt }: { publicKey?: string, expiresAt?: string | null } = {}) {
  const key = publicKey ? freshKey(publicKey) : undefined
  const slug = unaccented(`${base}-${name}`).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 30).replace(/-$/, '')
  let login = `${slug}-bot`
  let token: string | undefined
  transaction(() => {
    for (let i = 2; one('SELECT 1 FROM users WHERE name = ?', login); i++)
      login = `${slug}-bot-${i}`
    const id = insert('INSERT INTO users (name, full_name, email_notifications) VALUES (?, ?, 0)', login, name)
    run('INSERT INTO bots (user_id, org_id, repo_id, role, created_by) VALUES (?, ?, ?, ?, ?)', id, 'orgId' in scope ? scope.orgId : null, 'repoId' in scope ? scope.repoId : null, role, createdBy)
    if (key)
      run('INSERT INTO ssh_keys (user_id, name, public_key, fingerprint) VALUES (?, ?, ?, ?)', id, name, key.publicKey, key.fingerprint)
    else
      token = addToken(id, name, 'all', expiresAt)
  })
  return { login, token, fingerprint: key?.fingerprint }
}

/** A public key as someone pasted it, that no account has yet. */
export function freshKey(line: string) {
  const key = parsePublicKey(line)
  if (!key)
    throw createError({ statusCode: 400, message: t('That isn\'t a public key: paste the line from a .pub file (ssh-ed25519 AAAA…)') })
  if (one('SELECT 1 FROM ssh_keys WHERE fingerprint = ?', key.fingerprint))
    throw createError({ statusCode: 409, message: t('This key is already in use') })
  return key
}

/** Revokes one: its token or key goes and the bot is turned off, but stays, so what it wrote keeps its author. */
export function revokeBot(scope: BotScope, botId: number) {
  const [sql, id] = where(scope)
  if (!one(`SELECT 1 FROM bots b WHERE b.user_id = ? AND ${sql}`, botId, id))
    throw createError({ statusCode: 404, message: t('No such token') })
  transaction(() => {
    run('DELETE FROM tokens WHERE user_id = ?', botId)
    run('DELETE FROM ssh_keys WHERE user_id = ?', botId)
    run('UPDATE users SET disabled_at = ? WHERE id = ?', now(), botId)
  })
}

/** SQL: `u` (users) isn't a bot, for lists of people. */
export const NOT_BOT = 'u.id NOT IN (SELECT user_id FROM bots)'
