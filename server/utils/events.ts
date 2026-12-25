import type { RepoRow } from './repo'

// What happens in a repo, said once: the activity feed keeps it, the people following the issue or pull request get a
// notification, and webhooks send it out.

interface Commit { id: string, message: string, timestamp: string, author: { name: string, email: string } }

function record(repoId: number, actorId: number | null, kind: string, issueId: number | null, data: object = {}) {
  return insert('INSERT INTO activity (repo_id, actor_id, kind, issue_id, data) VALUES (?, ?, ?, ?, ?)', repoId, actorId, kind, issueId, JSON.stringify(data))
}

const ids = (sql: string, ...params: (string | number)[]) => all<{ id: number }>(sql, ...params).map(r => r.id)

// Notifications (emails, pushes) go out in their reader's language (users.locale; else the site's default).
// ponytail: someone who never picked a language gets the default one, as their browser's isn't known here. Remember
// the language of their last visit if that bothers anyone.

/** Why a notification came: "you were mentioned". */
function why(reason: string) {
  switch (reason) {
    case 'mention': return t('you were mentioned')
    case 'assigned': return t('it\'s assigned to you')
    case 'review_requested': return t('your review was asked for')
    case 'author': return t('you opened it')
    case 'commit_author': return t('it\'s your commit')
    case 'participating': return t('you commented on it')
    case 'subscribed': return t('you subscribed to it')
    case 'watching': return t('you watch this repository')
    case 'ci': return t('you started it')
  }
  return reason
}

/** What someone did, as a sentence: "mira closed it". */
function did(kind: string, review: string | null, actor: string | null) {
  const p = { actor: actor ?? t('Someone') }
  switch (kind) {
    case 'issue_opened': return t('{actor} opened this issue', p)
    case 'pull_opened': return t('{actor} opened this pull request', p)
    case 'issue_closed':
    case 'pull_closed': return t('{actor} closed it', p)
    case 'pull_merged': return t('{actor} merged it', p)
    case 'issue_reopened':
    case 'pull_reopened': return t('{actor} reopened it', p)
    case 'comment': return t('{actor} commented', p)
    case 'review': return review === 'approved' ? t('{actor} approved these changes', p) : t('{actor} asked for changes', p)
    case 'assigned': return t('{actor} assigned you', p)
    case 'issue_due': return t('It\'s due soon')
    case 'review_requested': return t('{actor} asked for your review', p)
    case 'review_dismissed': return t('{actor} dismissed your review', p)
  }
  return `${p.actor} ${kind}`
}

/** An email's last lines: why it came, and where to turn them off. */
function footer(reason: string, site: string) {
  return `--\n${t('You\'re getting this because {why}. Emails off: {url}', { why: why(reason), url: `${site}/settings` })}`
}

/** An issue or pull request opened, closed (a merged pull request says so), or reopened. */
export function issueEvent(repo: RepoRow, issueId: number, action: 'opened' | 'closed' | 'reopened', actorId: number | null) {
  const pull = findPull(issueId)
  const kind = `${pull ? 'pull' : 'issue'}_${action === 'closed' && pull?.mergedAt ? 'merged' : action}`
  const activityId = record(repo.id, actorId, kind, issueId)
  const text = action === 'opened' ? one<{ body: string }>('SELECT body FROM issues WHERE id = ?', issueId)?.body ?? '' : ''
  notify(repo, issueId, activityId, actorId, text)
  noteMentions(repo, issueId, actorId, text)
  issueHook(repo, issueId, action, actorId)
  // A fork's closed one has nothing to run any more, nor to ask anyone to let run.
  if (pull && action === 'closed')
    heldRuns(issueId).forEach(r => cancelRun(r.id))
  if (pull && !(action === 'closed' && pull.headOwner))
    actionsOnPull(repo, issueId, action, actorId)
}

/** A comment, or a review (approved, changes asked for), on an issue or pull request. */
export function commentEvent(repo: RepoRow, issueId: number, commentId: number, actorId: number | null) {
  const comment = one<{ body: string, kind: string }>('SELECT body, kind FROM comments WHERE id = ?', commentId)!
  const activityId = record(repo.id, actorId, comment.kind === 'comment' ? 'comment' : 'review', issueId, { comment: commentId, review: comment.kind })
  notify(repo, issueId, activityId, actorId, comment.body)
  noteMentions(repo, issueId, actorId, comment.body)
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

/** An issue is due the next day: the people on it hear of it, or whoever opened it if no one is. */
export function dueEvent(repo: RepoRow, issueId: number, dueOn: string) {
  const on = ids('SELECT user_id AS id FROM issue_assignees WHERE issue_id = ?', issueId)
  const people = on.length ? on : ids('SELECT author_id AS id FROM issues WHERE id = ? AND author_id IS NOT NULL', issueId)
  if (!people.length)
    return
  const activityId = record(repo.id, null, 'issue_due', issueId, { dueOn })
  for (const id of people)
    upsert(repo, id, issueId, on.length ? 'assigned' : 'author', activityId)
}

/** People asked for a review of a pull request: they hear of it, and so do webhooks (not chats: it's between them). */
export function reviewRequestedEvent(repo: RepoRow, issueId: number, userIds: number[], actorId: number | null) {
  if (!userIds.length)
    return
  const activityId = record(repo.id, actorId, 'review_requested', issueId, { reviewers: userIds })
  for (const id of userIds) {
    if (id !== actorId)
      upsert(repo, id, issueId, 'review_requested', activityId)
    const requested = userById(id)
    if (requested)
      emitHook(repo, 'pull_request', async () => ({ ...await pullBody(repo, issueId, 'review_requested'), requested_reviewer: { id, login: requested.name } }), actorId, { chat: false })
  }
}

/** Someone else dismissed their review: it counts no more, so whoever wrote it hears of it (not the others: it's in the thread). */
export function reviewDismissedEvent(repo: RepoRow, issueId: number, reviewer: number, review: number, actorId: number) {
  if (reviewer !== actorId)
    upsert(repo, reviewer, issueId, 'participating', record(repo.id, actorId, 'review_dismissed', issueId, { comment: review }))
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

/**
 * A comment on a line of a commit: in the feed, and a notification for those @mentioned, the commit's author (an
 * account with its email), others who commented on it, and the repo's watchers.
 */
export function commitCommentEvent(repo: RepoRow, commit: { sha: string, subject: string, email: string }, commentId: number, actorId: number | null) {
  // ponytail: no webhook (GitHub's commit_comment event); add it when a tool needs it.
  const text = one<{ body: string }>('SELECT body FROM commit_comments WHERE id = ?', commentId)?.body ?? ''
  const activityId = record(repo.id, actorId, 'commit_comment', null, { sha: commit.sha, subject: commit.subject, comment: commentId })
  const reasons = followers(repo, actorId, text, [
    [ids(`SELECT id FROM users WHERE kind = 'user' AND email = ?`, commit.email), 'author'],
    [ids('SELECT DISTINCT author_id AS id FROM commit_comments WHERE repo_id = ? AND sha = ? AND author_id IS NOT NULL', repo.id, commit.sha), 'participating'],
    [ids('SELECT user_id AS id FROM watches WHERE repo_id = ?', repo.id), 'watching'],
  ])
  const actor = actorId ? userById(actorId)?.name : undefined
  const site = siteUrl()
  for (const [id, reason] of reasons) {
    const user = userById(id)
    if (!user || !accessTo(repo, user))
      continue
    withLocale(user.locale, () => {
      const who = actor ?? t('Someone')
      pushTo(id, { title: `${repo.owner}/${repo.name} ${commit.sha.slice(0, 7)}`, body: t('{actor} commented: {text}', { actor: who, text: excerpt(text, 140) }), url: `/${repo.owner}/${repo.name}/commit/${commit.sha}` })
      if (user.emailNotifications) {
        sendMail(
          user.email,
          `[${repo.owner}/${repo.name}] ${commit.subject} (${commit.sha.slice(0, 7)})`,
          `${t('{actor} commented on {commit}.', { actor: who, commit: commit.sha.slice(0, 7) })}\n\n${text}\n\n${site}/${repo.owner}/${repo.name}/commit/${commit.sha}\n\n${footer(reason === 'author' ? 'commit_author' : reason, site)}`,
          { 'List-ID': `${repo.owner}/${repo.name} <${repo.name}.${repo.owner.replaceAll('/', '.')}.${new URL(site).hostname}>` },
        )
      }
    })
    commitNotification(id, repo.id, commit.sha, reason, activityId)
  }
}

/** A release published. */
export function releaseEvent(repo: RepoRow, tag: string, title: string, actorId: number | null) {
  record(repo.id, actorId, 'release', null, { tag, title })
  const body = releaseBody(repo, tag)
  if (!body)
    return
  emitHook(repo, 'release', body, actorId)
  actionsOnRelease(repo, tag, body, actorId)
}

/**
 * A CI run finished: webhooks hear of every one (chats only of what went wrong), and whoever started one that failed
 * gets a notification, on its commit.
 */
export function runFinishedEvent(repo: RepoRow, wfRun: { number: number, name: string, workflow: string, event: string, ref: string, sha: string, title: string, status: string, actorId: number | null }) {
  runHook(repo, wfRun)
  const user = wfRun.actorId ? userById(wfRun.actorId) : undefined
  if (wfRun.status !== 'failure' || !user || !accessTo(repo, user))
    return
  const activityId = record(repo.id, null, 'ci_failed', null, { sha: wfRun.sha, subject: wfRun.title, run: wfRun.number, name: wfRun.name })
  const path = `/${repo.owner}/${repo.name}/actions/runs/${wfRun.number}`
  withLocale(user.locale, () => {
    const failed = t('{workflow} failed on {branch}', { workflow: wfRun.name, branch: wfRun.ref.replace(/^refs\/(?:heads|tags)\//, '').replace(/^refs\/pull\/(\d+)\/head$/, '#$1') })
    pushTo(user.id, { title: `${repo.owner}/${repo.name}: ${wfRun.title}`, body: failed, url: path })
    if (user.emailNotifications) {
      const site = siteUrl()
      sendMail(user.email, `[${repo.owner}/${repo.name}] ${failed} (${wfRun.sha.slice(0, 7)})`, `${failed}.\n\n${wfRun.title}\n\n${site}${path}\n\n${footer('ci', site)}`, { 'List-ID': `${repo.owner}/${repo.name} <${repo.name}.${repo.owner.replaceAll('/', '.')}.${new URL(site).hostname}>` })
    }
  })
  commitNotification(user.id, repo.id, wfRun.sha, 'ci', activityId)
}

// Told again before it's read, a notification still says it asks something of them, whatever else happened since.
const ASKS = `('mention', 'assigned', 'review_requested')`
const REASON = `reason = CASE WHEN read_at IS NULL AND reason IN ${ASKS} AND excluded.reason NOT IN ${ASKS} THEN reason ELSE excluded.reason END`

function commitNotification(userId: number, repoId: number, sha: string, reason: string, activityId: number) {
  run(
    `INSERT INTO notifications (user_id, repo_id, sha, reason, activity_id, read_at, updated_at) VALUES (?, ?, ?, ?, ?, NULL, ?)
     ON CONFLICT (user_id, repo_id, sha) DO UPDATE SET ${REASON}, activity_id = excluded.activity_id, read_at = NULL, updated_at = excluded.updated_at`,
    userId,
    repoId,
    sha,
    reason,
    activityId,
    now(),
  )
}

/**
 * Notifies the people following an issue: those @mentioned in this text, its assignees, its author, everyone who
 * commented, those who subscribed, and the repo's watchers (each for the first of those reasons), but not the one who
 * did it, those who muted it (unless mentioned or assigned), and only people who can still see it.
 */
function notify(repo: RepoRow, issueId: number, activityId: number, actorId: number | null, text: string) {
  const reasons = followers(repo, actorId, text, [
    [ids('SELECT user_id AS id FROM issue_assignees WHERE issue_id = ?', issueId), 'assigned'],
    [ids('SELECT author_id AS id FROM issues WHERE id = ? AND author_id IS NOT NULL', issueId), 'author'],
    [ids('SELECT DISTINCT author_id AS id FROM comments WHERE issue_id = ? AND author_id IS NOT NULL', issueId), 'participating'],
    [ids('SELECT user_id AS id FROM issue_subscriptions WHERE issue_id = ? AND subscribed = 1', issueId), 'subscribed'],
    [ids('SELECT user_id AS id FROM watches WHERE repo_id = ?', repo.id), 'watching'],
  ])
  const muted = new Set(ids('SELECT user_id AS id FROM issue_subscriptions WHERE issue_id = ? AND subscribed = 0', issueId))
  for (const [id, reason] of reasons) {
    if (!muted.has(id) || reason === 'mention' || reason === 'assigned')
      upsert(repo, id, issueId, reason, activityId)
  }
}

/**
 * Person → why they hear of it: @mentioned in the text, or in a team that is (@acme/backend, by someone who can write
 * here or is in that organization: a stranger wakes no team), else the first group they're in; never the one who did it.
 */
function followers(repo: RepoRow, actorId: number | null, text: string, groups: [number[], string][]) {
  const found: string[] = []
  const teams: string[] = []
  outsideCode(text, prose => {
    found.push(...mentionsIn(prose))
    teams.push(...teamsIn(prose))
    return prose
  })
  const names = [...new Set(found)]
  const reasons = new Map<number, string>()
  const add = (list: number[], reason: string) => list.forEach(id => id !== actorId && !reasons.has(id) && reasons.set(id, reason))
  if (names.length)
    add(ids(`SELECT id FROM users WHERE kind = 'user' AND name IN (${names.map(() => '?').join(', ')})`, ...names), 'mention')
  const actor = teams.length && actorId ? userById(actorId) : undefined
  if (actor) {
    const writes = hasAccess(accessTo(repo, actor), 'write')
    for (const team of [...new Set(teams)].slice(0, 10)) {
      const org = one<{ id: number }>(`SELECT id FROM users WHERE kind = 'org' AND name = ?`, teamOwner(team))
      if (org && (writes || orgRole(org.id, actor.id)))
        add(teamMembers(team).map(m => m.id), 'mention')
    }
  }
  for (const [list, reason] of groups)
    add(list, reason)
  return reasons
}

function upsert(repo: RepoRow, userId: number, issueId: number, reason: string, activityId: number) {
  const user = userById(userId)
  if (!user || !accessTo(repo, user) || !canSeeConfidential(user, issueId))
    return
  withLocale(user.locale, () => {
    if (user.emailNotifications)
      email(repo, user.email, issueId, reason, activityId)
    push(repo, userId, issueId, activityId)
  })
  run(
    `INSERT INTO notifications (user_id, issue_id, reason, activity_id, read_at, updated_at) VALUES (?, ?, ?, ?, NULL, ?)
     ON CONFLICT (user_id, issue_id) DO UPDATE SET ${REASON}, activity_id = excluded.activity_id, read_at = NULL, updated_at = excluded.updated_at`,
    userId,
    issueId,
    reason,
    activityId,
    now(),
  )
}

/** The notification as a push to their browsers (push.ts), if they turned that on: who did what, and the link. */
function push(repo: RepoRow, userId: number, issueId: number, activityId: number) {
  const issue = one<{ number: number, title: string, isPull: number }>('SELECT i.number, i.title, p.issue_id IS NOT NULL AS isPull FROM issues i LEFT JOIN pull_requests p ON p.issue_id = i.id WHERE i.id = ?', issueId)
  const a = one<{ kind: string, actor: string | null, comment: number | null, review: string | null }>(
    `SELECT a.kind, u.name AS actor, json_extract(a.data, '$.comment') AS comment, json_extract(a.data, '$.review') AS review FROM activity a LEFT JOIN users u ON u.id = a.actor_id WHERE a.id = ?`,
    activityId,
  )
  if (!issue || !a)
    return
  pushTo(userId, {
    title: `${issue.title} (#${issue.number})`,
    body: `${repo.owner}/${repo.name}: ${did(a.kind, a.review, a.actor)}`,
    url: `/${repo.owner}/${repo.name}/${issue.isPull ? 'pull' : 'issues'}/${issue.number}${a.comment ? `#comment-${a.comment}` : ''}`,
  })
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
  const site = siteUrl()
  const host = new URL(site).hostname
  const path = `${repo.owner}/${repo.name}/${issue.isPull ? 'pull' : 'issues'}/${issue.number}`
  // One conversation in the mail program: every email on it answers the same (never sent) first one.
  const thread = `<${path}@${host}>`
  sendMail(
    to,
    `[${repo.owner}/${repo.name}] ${issue.title} (#${issue.number})`,
    `${did(a.kind, a.review, a.actor)}.${text ? `\n\n${text}` : ''}\n\n${site}/${path}${a.comment ? `#comment-${a.comment}` : ''}\n\n${footer(reason, site)}`,
    { 'List-ID': `${repo.owner}/${repo.name} <${repo.name}.${repo.owner.replaceAll('/', '.')}.${host}>`, 'In-Reply-To': thread, 'References': thread },
  )
}
