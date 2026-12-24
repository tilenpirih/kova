/** A repo's releases as a feed, the newest 30. */
export default defineEventHandler(async event => {
  const { repo } = await openRepo(event)
  const releases = all<{ tag: string, title: string, body: string, author: string | null, createdAt: string }>(
    `SELECT r.tag, r.title, r.body, u.name AS author, r.created_at AS createdAt FROM releases r LEFT JOIN users u ON u.id = r.author_id
     WHERE r.repo_id = ? AND r.draft = 0 ORDER BY r.created_at DESC, r.id DESC LIMIT 30`,
    repo.id,
  )
  const at = `/${repo.owner}/${repo.name}`
  return sendFeed(event, {
    title: t('Releases of {repo}', { repo: `${repo.owner}/${repo.name}` }),
    url: `${at}/releases`,
    entries: releases.map(r => {
      const url = `${at}/releases#${encodeURIComponent(r.tag)}`
      return { id: url, url, title: r.title || r.tag, updated: r.createdAt, author: r.author, html: renderIssueText(r.body, repo, r.tag) }
    }),
  })
})
