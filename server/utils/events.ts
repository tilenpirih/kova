import type { RepoRow } from './repo'

// What happens in a repo, said once: the activity feed keeps it, the people following the issue or pull request get a
// notification, and webhooks send it out.

interface Commit { id: string, message: string, timestamp: string, author: { name: string, email: string } }

function record(repoId: number, actorId: number | null, kind: string, issueId: number | null, data: object = {}) {
  return insert('INSERT INTO activity (repo_id, actor_id, kind, issue_id, data) VALUES (?, ?, ?, ?, ?)', repoId, actorId, kind, issueId, JSON.stringify(data))
}

/** An issue or pull request opened, closed (a merged pull request says so), or reopened. */
export function issueEvent(repo: RepoRow, issueId: number, action: 'opened' | 'closed' | 'reopened', actorId: number | null) {
  const pull = findPull(issueId)
  const kind = `${pull ? 'pull' : 'issue'}_${action === 'closed' && pull?.mergedAt ? 'merged' : action}`
  const activityId = record(repo.id, actorId, kind, issueId)
  const text = action === 'opened' ? one<{ body: string }>('SELECT body FROM issues WHERE id = ?', issueId)?.body ?? '' : ''
  notify(repo, issueId, activityId, actorId, text)
  issueHook(repo, issueId, action, actorId)
}

/** A comment, or a review (approved, changes asked for), on an issue or pull request. */
export function commentEvent(repo: RepoRow, issueId: number, commentId: number, actorId: number | null) {
  const comment = one<{ body: string, kind: string }>('SELECT body, kind FROM comments WHERE id = ?', commentId)!
  const activityId = record(repo.id, actorId, comment.kind === 'comment' ? 'comment' : 'review', issueId, { comment: commentId, review: comment.kind })
  notify(repo, issueId, activityId, actorId, comment.body)
  // ponytail: reviews go out as issue_comment too; GitHub's pull_request_review event if a tool needs it.
  commentHook(repo, issueId, commentId, actorId)
}

/** People newly assigned: they hear of it. */
export function assignedEvent(repo: RepoRow, issueId: number, userIds: number[], actorId: number | null) {
  if (!userIds.length)
    return
  const activityId = record(repo.id, actorId, 'assigned', issueId, { assignees: userIds })
  for (const id of userIds) {
    if (id !== actorId)
      upsert(repo, id, issueId, 'assigned', activityId)
  }
}

/** A ref moved: pushed, merged into or edited in the browser. */
export function pushEvent(repo: RepoRow, ref: PushedRef, commits: Commit[], actorId: number | null) {
  record(repo.id, actorId, 'push', null, {
    ref: ref.ref,
    before: ref.old,
    after: ref.sha,
    deleted: /^0+$/.test(ref.sha),
    count: commits.length,
    commits: commits.slice(0, 5).map(c => ({ sha: c.id, message: c.message.split('\n')[0] })),
  })
  pushHook(repo, ref, commits, actorId)
}

/** A comment on a line of a commit: in the feed of the repo's watchers. */
export function commitCommentEvent(repo: RepoRow, sha: string, commentId: number, actorId: number | null) {
  // ponytail: no notification (they're one per issue) and no webhook (GitHub's commit_comment); add them when asked.
  record(repo.id, actorId, 'commit_comment', null, { sha, comment: commentId })
}

/** A release published. */
export function releaseEvent(repo: RepoRow, tag: string, title: string, actorId: number | null) {
  record(repo.id, actorId, 'release', null, { tag, title })
}

const MENTION = /(?<![\w@/])@([\w-][\w.-]*)/g

/**
 * Notifies the people following an issue: those @mentioned in this text, its assignees, its author, everyone who
 * commented, and the repo's watchers (each for the first of those reasons), but not the one who did it, and only
 * people who can still see the repo.
 */
function notify(repo: RepoRow, issueId: number, activityId: number, actorId: number | null, text: string) {
  const names = [...new Set([...text.matchAll(MENTION)].map(m => m[1]!.replace(/\.$/, '')))]
  const ids = (sql: string, ...params: (string | number)[]) => all<{ id: number }>(sql, ...params).map(r => r.id)
  const reasons = new Map<number, string>()
  const add = (list: number[], reason: string) => list.forEach(id => id !== actorId && !reasons.has(id) && reasons.set(id, reason))
  if (names.length)
    add(ids(`SELECT id FROM users WHERE kind = 'user' AND name IN (${names.map(() => '?').join(', ')})`, ...names), 'mention')
  add(ids('SELECT user_id AS id FROM issue_assignees WHERE issue_id = ?', issueId), 'assigned')
  add(ids('SELECT author_id AS id FROM issues WHERE id = ? AND author_id IS NOT NULL', issueId), 'author')
  add(ids('SELECT DISTINCT author_id AS id FROM comments WHERE issue_id = ? AND author_id IS NOT NULL', issueId), 'participating')
  add(ids('SELECT user_id AS id FROM watches WHERE repo_id = ?', repo.id), 'watching')
  for (const [id, reason] of reasons)
    upsert(repo, id, issueId, reason, activityId)
}

function upsert(repo: RepoRow, userId: number, issueId: number, reason: string, activityId: number) {
  const user = userById(userId)
  if (!user || !accessTo(repo, user))
    return
  if (user.emailNotifications)
    email(repo, user.email, issueId, reason, activityId)
  run(
    `INSERT INTO notifications (user_id, issue_id, reason, activity_id, read_at, updated_at) VALUES (?, ?, ?, ?, NULL, ?)
     ON CONFLICT (user_id, issue_id) DO UPDATE SET reason = excluded.reason, activity_id = excluded.activity_id, read_at = NULL, updated_at = excluded.updated_at`,
    userId,
    issueId,
    reason,
    activityId,
    now(),
  )
}

const WHY: Record<string, string> = {
  mention: 'you were mentioned',
  assigned: 'it\'s assigned to you',
  author: 'you opened it',
  participating: 'you commented on it',
  watching: 'you watch this repository',
}
const DID: Record<string, string> = {
  issue_opened: 'opened this issue',
  pull_opened: 'opened this pull request',
  issue_closed: 'closed it',
  pull_closed: 'closed it',
  pull_merged: 'merged it',
  issue_reopened: 'reopened it',
  pull_reopened: 'reopened it',
  comment: 'commented',
  review: 'reviewed it',
  assigned: 'assigned you',
}

/** The notification by email (mail.ts: only with SMTP): what happened, the text, a link, and why it came. */
function email(repo: RepoRow, to: string, issueId: number, reason: string, activityId: number) {
  const issue = one<{ number: number, title: string, body: string, isPull: number }>(
    'SELECT i.number, i.title, i.body, p.issue_id IS NOT NULL AS isPull FROM issues i LEFT JOIN pull_requests p ON p.issue_id = i.id WHERE i.id = ?',
    issueId,
  )
  const a = one<{ kind: string, actor: string | null, comment: number | null, review: string | null }>(
    `SELECT a.kind, u.name AS actor, json_extract(a.data, '$.comment') AS comment, json_extract(a.data, '$.review') AS review
     FROM activity a LEFT JOIN users u ON u.id = a.actor_id WHERE a.id = ?`,
    activityId,
  )
  if (!issue || !a)
    return
  const text = a.comment ? one<{ body: string }>('SELECT body FROM comments WHERE id = ?', a.comment)?.body : a.kind.endsWith('_opened') ? issue.body : ''
  const did = a.kind === 'review' ? (a.review === 'approved' ? 'approved these changes' : 'asked for changes') : DID[a.kind] ?? a.kind
  const site = siteUrl()
  const url = `${site}/${repo.owner}/${repo.name}/${issue.isPull ? 'pull' : 'issues'}/${issue.number}`
  sendMail(
    to,
    `[${repo.owner}/${repo.name}] ${issue.title} (#${issue.number})`,
    `${a.actor ?? 'Someone'} ${did}.${text ? `\n\n${text}` : ''}\n\n${url}\n\n--\nYou're getting this because ${WHY[reason] ?? reason}. Emails off: ${site}/settings`,
    { 'List-ID': `${repo.owner}/${repo.name} <${repo.name}.${repo.owner}.${new URL(site).hostname}>` },
  )
}
