import type { ActivityItem } from '#shared/types/site'

/** Activity rows, newest first, in repos the viewer can see; `where` narrows it (a feed, a profile). */
export function activityFor(viewer: Parameters<typeof visibleRepos>[0], where: string, params: (string | number)[], { before = 0, limit = 30 } = {}): ActivityItem[] {
  const visible = visibleRepos(viewer)
  const see = seeConfidential(viewer)
  return all<Omit<ActivityItem, 'issue' | 'data'> & { data: string, number: number | null, title: string | null, isPull: number }>(
    `SELECT a.id, a.kind, a.data, a.created_at AS createdAt, u.name AS actor, o.name AS owner, r.name AS repo,
       i.number, i.title, p.issue_id IS NOT NULL AS isPull,
       CASE WHEN a.kind IN ('comment', 'review') THEN (SELECT substr(body, 1, 2000) FROM comments WHERE id = json_extract(a.data, '$.comment'))
         WHEN a.kind = 'commit_comment' THEN (SELECT substr(body, 1, 2000) FROM commit_comments WHERE id = json_extract(a.data, '$.comment')) END AS excerpt
     FROM activity a JOIN repos r ON r.id = a.repo_id JOIN users o ON o.id = r.owner_id LEFT JOIN users u ON u.id = a.actor_id
       LEFT JOIN issues i ON i.id = a.issue_id LEFT JOIN pull_requests p ON p.issue_id = a.issue_id
     WHERE ${visible.where} AND (i.id IS NULL OR ${see.where}) AND a.kind NOT IN ('assigned', 'review_requested', 'ci_failed', 'issue_due', 'review_dismissed') AND ${where} ${before ? 'AND a.id < ?' : ''}
     ORDER BY a.created_at DESC, a.id DESC LIMIT ?`,
    ...visible.params,
    ...see.params,
    ...params,
    ...(before ? [before] : []),
    limit,
  ).map(({ number, title, isPull, data, ...a }) => ({
    ...a,
    excerpt: a.excerpt && (excerpt(a.excerpt) || null),
    data: JSON.parse(data),
    issue: number === null ? null : { number, title: title!, pull: !!isPull },
  }))
}
