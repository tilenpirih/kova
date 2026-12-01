/**
 * What you hear of: the repos you watch, and the open issues and pull requests you follow (yours, on you, commented
 * on, subscribed to, or in a watched repo; not those you muted). The last changed first, 100 of them.
 */
export default defineEventHandler(event => {
  const user = requireUser(event)
  const visible = visibleRepos(user)
  const repos = all<RepoRow>(
    `SELECT ${REPO_COLUMNS} FROM watches w JOIN repos r ON r.id = w.repo_id JOIN users o ON o.id = r.owner_id
     WHERE w.user_id = ? AND ${visible.where} ORDER BY o.name, r.name`,
    user.id,
    ...visible.params,
  ).map(toSummary)
  const see = seeConfidential(user)
  const issues = queryIssues(null, ['i.closed_at IS NULL', visible.where, see.where, FOLLOWS], [...visible.params, ...see.params, ...followsParams(user!.id)], 100)
  return { repos, issues }
})
