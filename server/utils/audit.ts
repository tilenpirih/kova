import type { H3Event } from 'h3'
import type { AuditEntry, SessionUser } from '#shared/types/site'
import type { RepoRow } from './repo'

// The audit log (migration 45): who signed in and how, who failed to, security changes to accounts, and what admins
// and owners change (people, access, repositories, organizations, the site). Site administration → Audit log shows
// it all; Settings → Security shows each person their own. Kept for good, as GitLab's: a row is ~150 bytes.

export interface AuditTarget { type: 'user' | 'repo' | 'org' | 'site' | 'runner', id?: number | null, name?: string | null }

/**
 * One entry. The actor is the signed-in user unless given (a sign-in has none yet; a failed one, only the name typed);
 * the address is the request's.
 */
export function audit(event: H3Event | undefined, action: string, target?: AuditTarget, details: Record<string, unknown> = {}, actor?: { id: number | null, name: string | null }) {
  const user = event?.context.user
  const who = actor ?? { id: user?.id ?? null, name: user?.name ?? null }
  const ip = event && clientIp(event) !== 'unknown' ? clientIp(event) : null
  insert(
    'INSERT INTO audit_log (action, actor_id, actor_name, target_type, target_id, target_name, details, ip) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    action,
    who.id,
    who.name,
    target?.type ?? null,
    target?.id ?? null,
    target?.name ?? null,
    JSON.stringify(details),
    ip,
  )
  tellOfChange(action, target, details, ip)
}

export const repoTarget = (repo: Pick<RepoRow, 'id' | 'owner' | 'name'>): AuditTarget => ({ type: 'repo', id: repo.id, name: `${repo.owner}/${repo.name}` })
export const userTarget = (user: { id: number, name: string }): AuditTarget => ({ type: 'user', id: user.id, name: user.name })

const COLUMNS = `id, action, actor_id AS actorId, actor_name AS actorName, target_type AS targetType, target_id AS targetId,
  target_name AS targetName, details, ip, created_at AS createdAt`
const PAGE = 50

/** Whether the page of what an entry is about is still there for `user`: a deleted repo or person has none to link to. */
function isThere(user: SessionUser, type: AuditEntry['targetType'], name: string | null) {
  if (!name || !['user', 'org', 'repo'].includes(type ?? ''))
    return false
  if (type !== 'repo')
    return !!findOwner(name)
  const at = name.lastIndexOf('/')
  const repo = findRepoOrMoved(name.slice(0, at), name.slice(at + 1))
  const visible = visibleRepos(user)
  return !!repo && !!one(`SELECT 1 FROM repos r WHERE r.id = ? AND ${visible.where}`, repo.id, ...visible.params)
}

/** A page of entries, newest first, matching `where` (SQL with ? parameters), as `user` sees them. */
export function auditPage(user: SessionUser, where: string, params: (string | number)[], page: number) {
  const total = one<{ n: number }>(`SELECT count(*) AS n FROM audit_log WHERE ${where}`, ...params)!.n
  const entries = all<Omit<AuditEntry, 'details' | 'targetThere'> & { details: string }>(
    `SELECT ${COLUMNS} FROM audit_log WHERE ${where} ORDER BY id DESC LIMIT ? OFFSET ?`,
    ...params,
    PAGE,
    (page - 1) * PAGE,
  ).map(e => ({ ...e, details: JSON.parse(e.details) as Record<string, unknown>, targetThere: isThere(user, e.targetType, e.targetName) }))
  return { entries, total, pages: Math.max(1, Math.ceil(total / PAGE)) }
}
