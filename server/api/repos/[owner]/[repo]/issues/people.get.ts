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
  const names = (from: string) => all<{ name: string }>(
    `SELECT DISTINCT u.name FROM issues i ${from} WHERE i.repo_id = ? AND ${see.where} ORDER BY u.name`,
    repo.id,
    ...see.params,
  ).map(u => u.name)
  return {
    authors: names('JOIN users u ON u.id = i.author_id'),
    assignees: names('JOIN issue_assignees ia ON ia.issue_id = i.id JOIN users u ON u.id = ia.user_id'),
  }
})
