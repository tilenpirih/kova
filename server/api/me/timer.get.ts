/** The user's running stopwatch, with its issue, or null. */
export default defineEventHandler(event => {
  const user = event.context.user
  if (!user)
    return null
  return one<{ startedAt: string, owner: string, repo: string, number: number, title: string }>(
    `SELECT t.started_at AS startedAt, o.name AS owner, r.name AS repo, i.number, i.title
     FROM time_entries t JOIN issues i ON i.id = t.issue_id JOIN repos r ON r.id = i.repo_id JOIN users o ON o.id = r.owner_id
     WHERE t.user_id = ? AND t.seconds IS NULL`,
    user.id,
  ) ?? null
})
