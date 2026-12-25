import type { Release } from '#shared/types/issues'

/** Newest first, with their files; drafts only to those who can write. `?limit=` of them, on to the one `tag`ged so. */
export default defineEventHandler(async event => {
  const { limit, tag } = getQuery(event)
  const { repo, access } = await openRepo(event)
  const writer = hasAccess(access, 'write')
  const rows = all<Omit<Release, 'html' | 'assets' | 'draft' | 'prerelease'> & { draft: number, prerelease: number }>(
    `SELECT r.id, r.tag, r.title, r.body, r.draft, r.prerelease, u.name AS author, r.created_at AS createdAt
     FROM releases r LEFT JOIN users u ON u.id = r.author_id
     WHERE r.repo_id = ? ${writer ? '' : 'AND r.draft = 0'} ORDER BY r.created_at DESC, r.id DESC`,
    repo.id,
  )
  const assets = all<Release['assets'][number] & { releaseId: number }>(
    `SELECT a.release_id AS releaseId, a.id, a.name, a.size, a.downloads FROM release_assets a JOIN releases r ON r.id = a.release_id
     WHERE r.repo_id = ? ORDER BY a.name`,
    repo.id,
  )
  const files = Map.groupBy(assets, a => a.releaseId)
  const count = limit ? Math.max(whole(limit, 1), rows.findIndex(r => r.tag === tag) + 2) : rows.length
  return rows.slice(0, count).map((r): Release => ({
    ...r,
    draft: !!r.draft,
    prerelease: !!r.prerelease,
    html: renderIssueText(r.body, repo, r.tag),
    assets: (files.get(r.id) ?? []).map(({ releaseId, ...a }) => a),
  }))
})
