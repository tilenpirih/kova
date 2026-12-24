defineRouteMeta({
  openAPI: {
    tags: [
      'Issues',
    ],
    summary: 'Who opened the issues and pull requests, and who is on them',
  },
})

/** The people a list can be filtered by: who opened an issue or pull request here, and who has been on one. */
export default defineEventHandler(async event => {
  const { repo } = await openRepo(event)
  const see = seeConfidential(event.context.user)
  const names = (ids: string) => all<{ name: string }>(
    `SELECT name FROM users WHERE id IN (SELECT ${ids} WHERE i.repo_id = ? AND ${see.where}) ORDER BY name`,
    repo.id,
    ...see.params,
  ).map(u => u.name)
  return {
    authors: names('i.author_id FROM issues i'),
    assignees: names('ia.user_id FROM issues i JOIN issue_assignees ia ON ia.issue_id = i.id'),
  }
})
