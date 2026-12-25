import type { IssueComment, IssueDetail, Repeat, TimeEntry } from '#shared/types/issues'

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
  const locked = !!issue.lockedAt && !canWrite
  const summary = queryIssues(repo.id, ['i.id = ?'], [issue.id])[0]!
  const refs = await listRefs(dir)
  const ref = await defaultBranch(dir, refs) ?? 'main'
  const repoBranches = refs.filter(r => r.kind === 'branch').map(r => r.name)
  const render = (source: string) => renderIssueText(source, { owner: repo.owner, name: repo.name }, ref)
  const reactions = reactionsOf(issue.id, user)
  // Pending review comments: their author's only. By time, then as written: a migration brings them a kind at a time.
  const thread = all<Omit<IssueComment, 'html' | 'canEdit' | 'pending' | 'edited' | 'stale' | 'dismissed' | 'mine'> & { authorId: number | null, pending: number, edited: number, stale: number }>(
    `SELECT c.id, u.name AS author, c.author_id AS authorId, c.body AS source, c.kind, c.created_at AS createdAt,
       c.path, c.line, c.start_line AS startLine, c.side, c.commit_sha AS commitSha, c.pending, c.stale,
       c.edited_at IS NOT NULL AS edited,
       CASE WHEN t.issue_id IS NOT NULL THEN coalesce(ru.name, 'someone') END AS resolvedBy
     FROM comments c LEFT JOIN users u ON u.id = c.author_id
       LEFT JOIN resolved_threads t ON t.issue_id = c.issue_id AND t.path = c.path AND t.side = c.side AND t.line = c.line
         AND t.commit_sha = coalesce(c.commit_sha, '')
       LEFT JOIN users ru ON ru.id = t.user_id
     WHERE c.issue_id = ? AND (c.pending = 0 OR c.author_id = ?) ORDER BY c.created_at, c.id`,
    issue.id,
    user?.id ?? 0,
  ).map(({ authorId, pending, edited, stale, ...c }) => ({ ...c, pending: !!pending, edited: !!edited, stale: !!stale, dismissed: stale === 2, mine: !!user && user.id === authorId, html: ['comment', 'approved', 'changes_requested'].includes(c.kind) ? render(c.source) : '', reactions: reactions.get(c.id) ?? [], canEdit: canWrite || (!!user && user.id === authorId && !locked) }))
  const mentions = mentionsOf(issue.id, user)
  // Tracked time is the team's business: shown to those with write access, and to each person their own.
  const time: TimeEntry[] = canWrite || user
    ? all<TimeEntry>(
        `SELECT ${TIME_COLUMNS} FROM time_entries t JOIN users u ON u.id = t.user_id WHERE t.issue_id = ? ${canWrite ? '' : 'AND t.user_id = ?'} ORDER BY t.started_at DESC`,
        issue.id,
        ...(canWrite ? [] : [user!.id]),
      )
    : []
  const pull = summary.pull && findPull(issue.id)
  const kept = one<{ every: Repeat | null, at: string | null, pinnedAt: string | null }>('SELECT repeat AS every, repeat_at AS at, pinned_at AS pinnedAt FROM issues WHERE id = ?', issue.id)!
  // Branches for it: named after its number (12-fix-login), as "Create a branch" names them.
  const branches = summary.pull ? [] : repoBranches.filter(b => b.startsWith(`${issue.number}-`))
  const subscribed = !!user && !!one(`SELECT 1 FROM issues i WHERE i.id = ? AND ${FOLLOWS}`, issue.id, ...followsParams(user!.id))
  return {
    ...summary,
    pullDetail: pull ? await pullDetail({ dir, repo, access, issue, pull, user }) : null,
    source: issue.body,
    html: render(issue.body),
    reactions: reactions.get(0) ?? [],
    // The mentions go between the comments by their time.
    thread: mentions.length ? [...thread, ...mentions].sort((a, b) => a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : 0) : thread,
    time,
    canWrite,
    canEdit: canWrite || (!!user && user.id === issue.authorId && !locked),
    canDelete: hasAccess(access, 'admin') && !pull,
    subscribed,
    blockedBy: linkedIssues(issue.id, 'by', user),
    blocks: linkedIssues(issue.id, 'blocks', user),
    repeat: kept.every ? { every: kept.every, at: kept.at! } : null,
    pinned: !!kept.pinnedAt,
    locked: !!issue.lockedAt,
    branches,
    defaultBranch: ref,
    repoBranches,
  }
})
