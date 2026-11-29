import type { RepoSummary } from '#shared/types/git'

export default defineEventHandler(async event => {
  const root = useRuntimeConfig(event).dataDir
  // ponytail: a git process per repo per request; keep this in the database (Phase 2) once there are hundreds.
  const repos = await Promise.all((await listRepos(root)).map(async ({ owner, name }): Promise<RepoSummary> => {
    const dir = repoDir(root, owner, name)!
    const newest = await git(dir, ['for-each-ref', '--count=1', '--sort=-committerdate', '--format=%(committerdate:iso-strict)', 'refs/heads'])
      .catch(() => '')
    return { owner, name, description: await description(dir), updatedAt: newest.trim() || null }
  }))
  return repos.sort((a, b) => Date.parse(b.updatedAt ?? '0') - Date.parse(a.updatedAt ?? '0'))
})
