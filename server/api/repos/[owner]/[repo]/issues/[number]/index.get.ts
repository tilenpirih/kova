import type { IssueComment, IssueDetail, TimeEntry } from '#shared/types/issues'

defineRouteMeta({
  openAPI: {
    tags: [
      'Issues',
    ],
    summary: 'An issue or pull request with its comments and events',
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
      {
        in: 'path',
        name: 'number',
        required: true,
        schema: {
          type: 'integer',
        },
      },
    ],
  },
})

export default defineEventHandler(async (event): Promise<IssueDetail> => {
  const { repo, access, dir, issue } = await openIssue(event)
  const user = event.context.user
  // Seen: its notification is read.
  if (user)
    run('UPDATE notifications SET read_at = ? WHERE user_id = ? AND issue_id = ? AND read_at IS NULL', now(), user.id, issue.id)
  const canWrite = hasAccess(access, 'write')
  const summary = queryIssues(repo.id, ['i.id = ?'], [issue.id])[0]!
  const ref = await defaultBranch(dir, await listRefs(dir)) ?? 'main'
  const render = (source: string) => renderIssueText(source, { owner: repo.owner, name: repo.name }, ref)
  // Pending review comments: their author's only.
  const thread = all<Omit<IssueComment, 'html' | 'canEdit' | 'pending' | 'edited' | 'mine'> & { authorId: number | null, pending: number, edited: number }>(
    `SELECT c.id, u.name AS author, c.author_id AS authorId, c.body AS source, c.kind, c.created_at AS createdAt,
       c.path, c.line, c.side, c.commit_sha AS commitSha, c.pending,
       c.edited_at IS NOT NULL AS edited,
       CASE WHEN t.issue_id IS NOT NULL THEN coalesce(ru.name, 'someone') END AS resolvedBy
     FROM comments c LEFT JOIN users u ON u.id = c.author_id
       LEFT JOIN resolved_threads t ON t.issue_id = c.issue_id AND t.path = c.path AND t.side = c.side AND t.line = c.line
       LEFT JOIN users ru ON ru.id = t.user_id
     WHERE c.issue_id = ? AND (c.pending = 0 OR c.author_id = ?) ORDER BY c.id`,
    issue.id,
    user?.id ?? 0,
  ).map(({ authorId, pending, edited, ...c }) => ({ ...c, pending: !!pending, edited: !!edited, mine: !!user && user.id === authorId, html: ['comment', 'approved', 'changes_requested'].includes(c.kind) ? render(c.source) : '', canEdit: canWrite || (!!user && user.id === authorId) }))
  // Tracked time is the team's business: shown to those with write access, and to each person their own.
  const time: TimeEntry[] = canWrite || user
    ? all<TimeEntry>(
        `SELECT ${TIME_COLUMNS} FROM time_entries t JOIN users u ON u.id = t.user_id WHERE t.issue_id = ? ${canWrite ? '' : 'AND t.user_id = ?'} ORDER BY t.started_at DESC`,
        issue.id,
        ...(canWrite ? [] : [user!.id]),
      )
    : []
  const pull = summary.pull && findPull(issue.id)
  return {
    ...summary,
    pullDetail: pull ? await pullDetail({ dir, repo, access, issue, pull, user }) : null,
    source: issue.body,
    html: render(issue.body),
    thread,
    time,
    canWrite,
    canEdit: canWrite || (!!user && user.id === issue.authorId),
  }
})
