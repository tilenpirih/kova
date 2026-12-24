/** How many unread notifications you have, for the bell. */
export default defineEventHandler(event => {
  const user = event.context.user
  if (!user)
    return { unread: 0 }
  const see = visibleNotifications(user)
  return {
    unread: one<{ n: number }>(
      `SELECT count(*) AS n FROM notifications n LEFT JOIN issues i ON i.id = n.issue_id JOIN repos r ON r.id = coalesce(i.repo_id, n.repo_id)
       WHERE n.user_id = ? AND n.read_at IS NULL AND ${see.where}`,
      user.id,
      ...see.params,
    )!.n,
  }
})
