/**
 * How much ?user= did on each day of the last year, in repos the viewer can see: { "2026-12-24": 5 }, with days in
 * ?zone=. A push counts as its commits.
 */
export default defineEventHandler(event => {
  const { user, zone } = getQuery(event)
  const visible = visibleRepos(event.context.user)
  const see = seeConfidential(event.context.user)
  // By the hour, so a day is the viewer's own. ponytail: zones off by half an hour have the first or last one next door.
  const hours = all<{ hour: string, n: number }>(
    `SELECT substr(a.created_at, 1, 13) AS hour, sum(CASE WHEN a.kind = 'push' THEN min(50, max(1, coalesce(json_extract(a.data, '$.count'), 1))) ELSE 1 END) AS n
     FROM activity a JOIN repos r ON r.id = a.repo_id LEFT JOIN issues i ON i.id = a.issue_id
     WHERE a.actor_id = (SELECT id FROM users WHERE name = ?) AND a.created_at >= ? AND a.kind NOT IN ('assigned', 'review_requested', 'ci_failed', 'review_dismissed')
       AND ${visible.where} AND (i.id IS NULL OR ${see.where}) GROUP BY 1`,
    String(user ?? ''),
    new Date(Date.now() - 372 * 86_400_000).toISOString(),
    ...visible.params,
    ...see.params,
  )
  const days: Record<string, number> = {}
  for (const { hour, n } of hours) {
    const at = Date.parse(`${hour}:00:00Z`)
    const day = new Date(at + zoneOffset(at, String(zone || 'UTC')) * 60_000).toISOString().slice(0, 10)
    days[day] = (days[day] ?? 0) + n
  }
  return days
})
