import type { Repo } from '#shared/types/git'

defineRouteMeta({
  openAPI: {
    tags: [
      'Repositories',
    ],
    summary: 'A repository: branches, tags, your access',
    parameters: [
      {
        in: 'path',
        name: 'owner',
        required: true,
        schema: {
          type: 'string',
        },
      },
      {
        in: 'path',
        name: 'repo',
        required: true,
        schema: {
          type: 'string',
        },
      },
    ],
  },
})

export default defineEventHandler(async (event): Promise<Repo> => {
  const { repo, access, dir } = await openRepo(event)
  const user = event.context.user
  const refs = await listRefs(dir)
  const forkedFrom = repo.forkId ? repoById(repo.forkId) : undefined
  const upstream = forkedFrom && accessTo(forkedFrom, user) ? forkedFrom : undefined
  const see = seeConfidential(user)
  const open = one<{ issues: number, pulls: number }>(
    `SELECT count(*) FILTER (WHERE p.issue_id IS NULL) AS issues, count(p.issue_id) AS pulls
     FROM issues i LEFT JOIN pull_requests p ON p.issue_id = i.id WHERE i.repo_id = ? AND i.closed_at IS NULL AND ${see.where}`,
    repo.id,
    ...see.params,
  )!
  const upDir = upstream && repoDir(useRuntimeConfig().dataDir, upstream.owner, upstream.name)
  return {
    owner: repo.owner,
    name: repo.name,
    description: repo.description,
    private: !!repo.private,
    // Archived, it's read for everyone; admins keep the settings to unarchive it.
    access: accessTo(repo, user, { archive: false }) === 'admin' ? 'admin' : access,
    defaultBranch: await defaultBranch(dir, refs),
    branches: refs.filter(r => r.kind === 'branch').map(r => r.name),
    tags: refs.filter(r => r.kind === 'tag').map(r => r.name),
    topics: topicList(repo.topics),
    stars: repo.stars,
    starred: !!user && !!one('SELECT 1 FROM stars WHERE user_id = ? AND repo_id = ?', user.id, repo.id),
    watching: !!user && !!one('SELECT 1 FROM watches WHERE user_id = ? AND repo_id = ?', user.id, repo.id),
    archived: !!repo.archivedAt,
    template: !!repo.template,
    mergeMethods: mergeMethods(repo),
    deleteMerged: !!repo.deleteMerged,
    mirror: repo.mirrorUrl ? { url: repo.mirrorUrl, syncedAt: repo.mirrorSyncedAt, error: repo.mirrorError } : null,
    fork: upDir ? { owner: upstream.owner, name: upstream.name, defaultBranch: await defaultBranch(upDir, await listRefs(upDir)) } : null,
    forks: forkCount(repo.id, user),
    openIssues: open.issues,
    openPulls: open.pulls,
  }
})
