import type { NotificationItem } from '#shared/types/site'

/**
 * Your notifications, newest first: unread ones, or with `?all`, read or not; the last 100 or `?limit=`, of a `?reason=` or
 * a `?repo=` (owner/name). An issue's, or a commit's.
 */
export default defineEventHandler((event): NotificationItem[] => {
  const user = requireUser(event)
  const query = getQuery(event)
  const unreadOnly = query.all === undefined
  const only = filterNotifications(query)
  const see = visibleNotifications(user)
  return all<Omit<NotificationItem, 'issue' | 'commit' | 'last' | 'unread'> & { readAt: string | null, number: number | null, title: string | null, closedAt: string | null, isPull: number, mergedAt: string | null, sha: string | null, subject: string | null, kind: string | null, actor: string | null, comment: number | null, run: number | null }>(
    `SELECT n.id, n.reason, n.read_at AS readAt, n.updated_at AS updatedAt, o.name AS owner, r.name AS repo,
       i.number, i.title, i.closed_at AS closedAt, p.issue_id IS NOT NULL AS isPull, p.merged_at AS mergedAt,
       n.sha, json_extract(a.data, '$.subject') AS subject, a.kind, u.name AS actor, json_extract(a.data, '$.comment') AS comment, json_extract(a.data, '$.run') AS run
     FROM notifications n LEFT JOIN issues i ON i.id = n.issue_id JOIN repos r ON r.id = coalesce(i.repo_id, n.repo_id) JOIN users o ON o.id = r.owner_id
       LEFT JOIN pull_requests p ON p.issue_id = i.id LEFT JOIN activity a ON a.id = n.activity_id LEFT JOIN users u ON u.id = a.actor_id
     WHERE n.user_id = ? AND ${see.where} AND ${only.where} ${unreadOnly ? 'AND n.read_at IS NULL' : ''}
     ORDER BY n.updated_at DESC, n.id DESC LIMIT ?`,
    user.id,
    ...see.params,
    ...only.params,
    whole(query.limit, 100, 5000),
  ).map(n => ({
    id: n.id,
    reason: n.reason,
    unread: !n.readAt,
    updatedAt: n.updatedAt,
    owner: n.owner,
    repo: n.repo,
    issue: n.number === null ? null : { number: n.number, title: n.title!, pull: !!n.isPull, state: n.mergedAt ? 'merged' : n.closedAt ? 'closed' : 'open' },
    commit: n.sha ? { sha: n.sha, subject: n.subject ?? '' } : null,
    last: n.kind ? { kind: n.kind, actor: n.actor, comment: n.comment, run: n.run } : null,
  }))
})
