/** The files you marked viewed in this pull request, each with the version (blob) you saw. */
export default defineEventHandler(async event => {
  const user = event.context.user
  const { issue } = await openPull(event)
  if (!user)
    return {}
  return Object.fromEntries(all<{ path: string, blob: string }>('SELECT path, blob FROM pull_views WHERE user_id = ? AND issue_id = ?', user.id, issue.id).map(r => [r.path, r.blob]))
})
