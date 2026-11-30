import type { IssueComment } from '#shared/types/issues'

/** Comments on lines of a commit's diff, oldest first, shaped as a pull request's line comments. */
export default defineEventHandler(async (event): Promise<IssueComment[]> => {
  const { repo, access, dir } = await openRepo(event)
  const sha = await openCommit(dir, getRouterParam(event, 'sha') ?? '')
  const user = event.context.user
  // Seen: its notification is read.
  if (user)
    run('UPDATE notifications SET read_at = ? WHERE user_id = ? AND repo_id = ? AND sha = ? AND read_at IS NULL', now(), user.id, repo.id, sha)
  const ref = await defaultBranch(dir, await listRefs(dir)) ?? 'main'
  return all<Omit<IssueComment, 'html' | 'canEdit' | 'kind'> & { authorId: number | null }>(
    `SELECT c.id, u.name AS author, c.author_id AS authorId, c.body AS source, c.created_at AS createdAt, c.path, c.line, c.side, c.sha AS commitSha
     FROM commit_comments c LEFT JOIN users u ON u.id = c.author_id WHERE c.repo_id = ? AND c.sha = ? ORDER BY c.id`,
    repo.id,
    sha,
  ).map(({ authorId, ...c }) => ({
    ...c,
    kind: 'comment',
    html: renderIssueText(c.source, { owner: repo.owner, name: repo.name }, ref),
    canEdit: hasAccess(access, 'write') || (!!user && user.id === authorId),
  }))
})
