import type { TokenScope } from '#shared/types/site'
import { createHash, randomBytes } from 'node:crypto'
import { z } from 'zod'

// Access tokens: people's own (Settings → Tokens) and bots' (bots.ts). What one may do is auth.ts's tokenUser. Apart
// from both, as each needs these while it loads.

export const hashToken = (token: string) => createHash('sha256').update(token).digest('hex')

/** A new access token of a user's, shown once: only its hash is kept. */
export function addToken(userId: number, name: string, scope: TokenScope = 'all', expiresAt: string | null = null) {
  const token = `gt_${randomBytes(24).toString('base64url')}`
  insert('INSERT INTO tokens (user_id, name, token_hash, scope, expires_at) VALUES (?, ?, ?, ?, ?)', userId, name, hashToken(token), scope, expiresAt)
  return token
}

/** Until when a token works, as a request says it; for good without. */
export const tokenExpiry = z.iso.datetime({ offset: true }).transform(date => now(new Date(date))).refine(date => date > now(), { error: () => t('That\'s in the past') }).nullish()

/** What an organization's and a repo's token form send. A deploy key has no end: it's revoked. */
export const newBot = z.object({
  name: z.string().trim().min(1).max(60),
  role: z.enum(['read', 'write', 'maintain', 'admin']),
  publicKey: z.string().trim().max(16_384).optional(),
  expiresAt: tokenExpiry,
}).refine(b => !b.publicKey || !b.expiresAt, { path: ['expiresAt'], error: () => t('A key doesn\'t expire: revoke it') })
