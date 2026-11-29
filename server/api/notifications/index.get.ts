import type { NotificationItem } from '#shared/types/site'

/** Your notifications, newest first: unread ones, or with `?all`, the last 100 read or not. */
export default defineEventHandler((event): NotificationItem[] => {
  const user = requireUser(event)
  const unreadOnly = getQuery(event).all === undefined
  return all<Omit<NotificationItem, 'issue' | 'last' | 'unread'> & { readAt: string | null, number: number, title: string, closedAt: string | null, isPull: number, mergedAt: string | null, kind: string | null, actor: string | null }>(
    `SELECT n.id, n.reason, n.read_at AS readAt, n.updated_at AS updatedAt, o.name AS owner, r.name AS repo,
       i.number, i.title, i.closed_at AS closedAt, p.issue_id IS NOT NULL AS isPull, p.merged_at AS mergedAt,
       a.kind, u.name AS actor
     FROM notifications n JOIN issues i ON i.id = n.issue_id JOIN repos r ON r.id = i.repo_id JOIN users o ON o.id = r.owner_id
       LEFT JOIN pull_requests p ON p.issue_id = i.id LEFT JOIN activity a ON a.id = n.activity_id LEFT JOIN users u ON u.id = a.actor_id
     WHERE n.user_id = ? ${unreadOnly ? 'AND n.read_at IS NULL' : ''}
     ORDER BY n.updated_at DESC, n.id DESC LIMIT 100`,
    user.id,
  ).map(n => ({
    id: n.id,
    reason: n.reason,
    unread: !n.readAt,
    updatedAt: n.updatedAt,
    owner: n.owner,
    repo: n.repo,
    issue: { number: n.number, title: n.title, pull: !!n.isPull, state: n.mergedAt ? 'merged' : n.closedAt ? 'closed' : 'open' },
    last: n.kind ? { kind: n.kind, actor: n.actor } : null,
  }))
})
