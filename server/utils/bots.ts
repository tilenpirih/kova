import type { Access } from '#shared/types/git'
import { randomBytes } from 'node:crypto'

// Access tokens of an organization or a repo (migration 36): each one a bot, an account with that token alone, and a
// role there through repo_access. Made and revoked by the organization's owners or the repo's admins.

export type BotScope = { orgId: number } | { repoId: number }

const where = (scope: BotScope) => 'orgId' in scope ? ['b.org_id = ?', scope.orgId] as const : ['b.repo_id = ?', scope.repoId] as const

/** A scope's tokens: who (the bot's name and its token's), its role, when made and last used, by whom. */
export function botsOf(scope: BotScope) {
  const [sql, id] = where(scope)
  return all<{ id: number, login: string, name: string, role: Access, createdAt: string, lastUsedAt: string | null, createdBy: string | null, revoked: number }>(
    `SELECT u.id, u.name AS login, u.full_name AS name, b.role, u.created_at AS createdAt, max(t.last_used_at) AS lastUsedAt, c.name AS createdBy,
       u.disabled_at IS NOT NULL AS revoked
     FROM bots b JOIN users u ON u.id = b.user_id LEFT JOIN tokens t ON t.user_id = u.id LEFT JOIN users c ON c.id = b.created_by
     WHERE ${sql} AND u.disabled_at IS NULL GROUP BY u.id ORDER BY u.created_at DESC`,
    id,
  ).map(({ revoked: _, ...b }) => b)
}

/** A new token: its bot (named after where it's for and what, `acme-site-deploy`) and the token, shown once. */
export function createBot(scope: BotScope, base: string, name: string, role: Access, createdBy: number) {
  const slug = `${base}-${name}`.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 30)
  let login = `${slug}-bot`
  for (let i = 2; one('SELECT 1 FROM users WHERE name = ?', login); i++)
    login = `${slug}-bot-${i}`
  const token = `gt_${randomBytes(24).toString('base64url')}`
  transaction(() => {
    const id = insert('INSERT INTO users (name, full_name, email_notifications) VALUES (?, ?, 0)', login, name)
    run('INSERT INTO bots (user_id, org_id, repo_id, role, created_by) VALUES (?, ?, ?, ?, ?)', id, 'orgId' in scope ? scope.orgId : null, 'repoId' in scope ? scope.repoId : null, role, createdBy)
    run('INSERT INTO tokens (user_id, name, token_hash) VALUES (?, ?, ?)', id, name, hashToken(token))
  })
  return { login, token }
}

/** Revokes one: its token goes and the bot is turned off, but stays, so what it wrote keeps its author. */
export function revokeBot(scope: BotScope, botId: number) {
  const [sql, id] = where(scope)
  if (!one(`SELECT 1 FROM bots b WHERE b.user_id = ? AND ${sql}`, botId, id))
    throw createError({ statusCode: 404, statusMessage: 'No such token' })
  transaction(() => {
    run('DELETE FROM tokens WHERE user_id = ?', botId)
    run('UPDATE users SET disabled_at = ? WHERE id = ?', now(), botId)
  })
}

/** SQL: `u` (users) isn't a bot, for lists of people. */
export const NOT_BOT = 'u.id NOT IN (SELECT user_id FROM bots)'
