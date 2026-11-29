/**
 * The activity feed: what happened in the repos you watch, or with `?user=`, what someone did (in repos you can see).
 * `?before=<id>` for the next page.
 */
export default defineEventHandler(event => {
  const viewer = event.context.user
  const query = getQuery(event)
  const before = Number(query.before) || 0
  if (query.user)
    return activityFor(viewer, 'a.actor_id = (SELECT id FROM users WHERE name = ?)', [String(query.user)], { before })
  const user = requireUser(event)
  return activityFor(viewer, 'a.repo_id IN (SELECT repo_id FROM watches WHERE user_id = ?)', [user.id], { before })
})
