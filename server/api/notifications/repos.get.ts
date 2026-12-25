/** The repositories your notifications are from (unread ones, or with `?all`, read too), as owner/name: to filter them by. */
export default defineEventHandler(event => {
  const user = requireUser(event)
  const see = visibleNotifications(user)
  return all<{ name: string }>(
    `SELECT DISTINCT o.name || '/' || r.name AS name FROM notifications n LEFT JOIN issues i ON i.id = n.issue_id JOIN repos r ON r.id = coalesce(i.repo_id, n.repo_id)
       JOIN users o ON o.id = r.owner_id
     WHERE n.user_id = ? AND ${see.where} ${getQuery(event).all === undefined ? 'AND n.read_at IS NULL' : ''} ORDER BY name`,
    user.id,
    ...see.params,
  ).map(r => r.name)
})
