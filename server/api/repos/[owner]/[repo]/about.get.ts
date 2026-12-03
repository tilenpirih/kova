/**
 * What a repo's home shows beside its files, as GitHub's: languages by bytes and the number of commits at
 * `?commit=<sha>` (both kept per commit, server/utils/languages.ts and git.ts), and the latest release.
 */
export default defineEventHandler(async event => {
  const { repo, dir } = await openRepo(event)
  const commit = String(getQuery(event).commit ?? '')
  if (!/^[0-9a-f]{40,64}$/.test(commit))
    throw createError({ statusCode: 400, statusMessage: 'commit must be a full SHA' })
  const [languages, commits] = await Promise.all([repoLanguages(dir, commit), countCommits(dir, commit)]).catch(() => [])
  if (!languages)
    throw createError({ statusCode: 404, statusMessage: 'Commit not found' })
  const latest = one<{ tag: string, title: string, createdAt: string, count: number }>(
    `SELECT tag, title, created_at AS createdAt, (SELECT count(*) FROM releases WHERE repo_id = ? AND draft = 0) AS count
     FROM releases WHERE repo_id = ? AND draft = 0 AND prerelease = 0 ORDER BY created_at DESC, id DESC LIMIT 1`,
    repo.id,
    repo.id,
  )
  return { languages, commits: commits!, releases: latest ? { count: latest.count, latest: { tag: latest.tag, title: latest.title, createdAt: latest.createdAt } } : null }
})
