/** The newest 30 commits of a branch (?ref=, else the default one) as a feed. */
export default defineEventHandler(async event => {
  const { repo, dir } = await openRepo(event)
  const at = await openQuerySpec(event, dir)
  const commits = await log(dir, at.commit, { path: at.path, count: 30 })
  const path = `/${repo.owner}/${repo.name}`
  return sendFeed(event, {
    title: t('Commits to {repo} ({ref})', { repo: `${repo.owner}/${repo.name}`, ref: at.ref }),
    url: `${path}/commits/${at.ref.split('/').map(encodeURIComponent).join('/')}`,
    entries: commits.map(c => ({ id: `${path}/commit/${c.sha}`, url: `${path}/commit/${c.sha}`, title: c.subject, updated: c.date, author: c.author })),
  })
})
