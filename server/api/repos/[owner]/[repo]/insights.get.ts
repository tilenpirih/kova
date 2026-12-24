import type { Insights } from '#shared/types/git'

const WEEKS = 52
const DAY = 86_400

defineRouteMeta({
  openAPI: {
    tags: [
      'Repositories',
    ],
    summary: 'Who commits and how much, by week, and what happened with issues and pull requests in the last ?days=',
  },
})

/** Commits on the default branch by week and by person, and what the last ?days= (30) brought. */
export default defineEventHandler(async (event): Promise<Insights> => {
  const { repo, dir } = await openRepo(event)
  const days = Math.min(365, Math.max(1, Math.trunc(Number(getQuery(event).days)) || 30))
  // Weeks start on Monday, in UTC; this one is the last. The epoch was a Thursday.
  const today = Math.floor(Date.now() / 1000 / DAY)
  const start = (today - (today + 3) % 7 - (WEEKS - 1) * 7) * DAY
  const refs = await listRefs(dir)
  const branch = await defaultBranch(dir, refs)
  const head = refs.find(r => r.kind === 'branch' && r.name === branch)?.commit
  const people = head ? await commitTally(dir, head, start, WEEKS) : []

  const since = new Date(Date.now() - days * DAY * 1000).toISOString().replace(/\.\d+Z$/, 'Z')
  const see = seeConfidential(event.context.user)
  const recent = one<{ issuesOpened: number, issuesClosed: number, pullsOpened: number, pullsMerged: number }>(
    `SELECT count(*) FILTER (WHERE p.issue_id IS NULL AND i.created_at >= ?1) AS issuesOpened,
       count(*) FILTER (WHERE p.issue_id IS NULL AND i.closed_at >= ?1) AS issuesClosed,
       count(*) FILTER (WHERE p.issue_id IS NOT NULL AND i.created_at >= ?1) AS pullsOpened,
       count(*) FILTER (WHERE p.merged_at >= ?1) AS pullsMerged
     FROM issues i LEFT JOIN pull_requests p ON p.issue_id = i.id
     WHERE i.repo_id = ?2 AND (i.closed_at IS NULL OR i.closed_at >= ?1) AND ${see.where}`,
    since,
    repo.id,
    ...see.params,
  )!
  return {
    branch,
    start: new Date(start * 1000).toISOString(),
    commits: people.reduce((n, p) => n + p.commits, 0),
    weeks: Array.from({ length: WEEKS }, (_, w) => people.reduce((n, p) => n + p.weeks[w]!, 0)),
    count: people.length,
    people: people.slice(0, 100),
    recent,
  }
})
