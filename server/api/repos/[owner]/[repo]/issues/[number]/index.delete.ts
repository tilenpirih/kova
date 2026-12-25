defineRouteMeta({
  openAPI: {
    tags: ['Issues'],
    summary: 'Delete an issue, with its comments and tracked time (repository admins)',
    parameters: [
      { in: 'path', name: 'owner', required: true, schema: { type: 'string' } },
      { in: 'path', name: 'repo', required: true, schema: { type: 'string' } },
      { in: 'path', name: 'number', required: true, schema: { type: 'integer' } },
    ],
  },
})

/**
 * Deletes an issue for good: spam, or a secret someone pasted (closing is for the rest). Its number is never given
 * again, so an old link to it leads nowhere instead of to another issue. A pull request stays: its commits do too.
 */
export default defineEventHandler(async event => {
  const user = requireUser(event)
  const { repo, issue } = await openIssue(event, 'admin')
  if (findPull(issue.id))
    throw createError({ statusCode: 400, message: t('A pull request can be closed, not deleted') })
  issueDeletedHook(repo, issue.id, user.id)
  transaction(() => {
    run('UPDATE repos SET last_number = max(last_number, ?) WHERE id = ?', issue.number, repo.id)
    run('DELETE FROM issues WHERE id = ?', issue.id)
  })
  audit(event, 'repo.issue_deleted', repoTarget(repo), { number: issue.number, title: issue.title })
  return { ok: true }
})
