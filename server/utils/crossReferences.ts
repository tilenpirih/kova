import type { IssueComment } from '#shared/types/issues'
import type { RepoRow } from './repo'

// "bob mentioned this in acme/site#12": an issue named in another one's text or comments has a line in its own thread.

/** The issues a text names, from the issue it's in: kept for their threads, if who wrote it may see them. */
export function noteMentions(repo: RepoRow, sourceId: number, actorId: number | null, text: string) {
  const prose: string[] = []
  outsideCode(text, part => {
    prose.push(part)
    return part
  })
  const named = issuesIn(prose.join(' '), siteUrl()).slice(0, 20)
  if (!named.length)
    return
  const actor = actorId ? userById(actorId) : undefined
  for (const { repo: path, number } of named) {
    const at = path?.lastIndexOf('/') ?? 0
    const target = path ? findRepoOrMoved(path.slice(0, at), path.slice(at + 1)) : repo
    if (!target || (target.id !== repo.id && !accessTo(target, actor)))
      continue
    const issue = one<{ id: number, confidential: number }>('SELECT id, confidential FROM issues WHERE repo_id = ? AND number = ?', target.id, number)
    if (!issue || issue.id === sourceId || (issue.confidential && !canSeeConfidential(actor, issue.id)))
      continue
    run('INSERT OR IGNORE INTO issue_mentions (issue_id, source_id, actor_id) VALUES (?, ?, ?)', issue.id, sourceId, actorId)
  }
}

/** The lines of an issue's thread saying where it was mentioned: only places the viewer can see. */
export function mentionsOf(issueId: number, user?: SessionUser): IssueComment[] {
  const [repos, issues] = [visibleRepos(user), seeConfidential(user)]
  return all<{ id: number, author: string | null, createdAt: string, repo: string, number: number, title: string, closed: number, merged: number, isPull: number }>(
    `SELECT -i.id AS id, u.name AS author, m.created_at AS createdAt, o.name || '/' || r.name AS repo, i.number, i.title,
       i.closed_at IS NOT NULL AS closed, p.merged_at IS NOT NULL AS merged, p.issue_id IS NOT NULL AS isPull
     FROM issue_mentions m JOIN issues i ON i.id = m.source_id JOIN repos r ON r.id = i.repo_id JOIN users o ON o.id = r.owner_id
       LEFT JOIN pull_requests p ON p.issue_id = i.id LEFT JOIN users u ON u.id = m.actor_id
     WHERE m.issue_id = ? AND ${repos.where} AND ${issues.where} ORDER BY m.created_at DESC LIMIT 100`,
    issueId,
    ...repos.params,
    ...issues.params,
  ).map(({ id, author, createdAt, repo, number, title, closed, merged, isPull }) => ({
    id,
    author,
    createdAt,
    kind: 'mentioned',
    source: '',
    html: '',
    canEdit: false,
    path: null,
    line: null,
    startLine: null,
    side: null,
    commitSha: null,
    from: { repo, number, title, state: merged ? 'merged' : closed ? 'closed' : 'open', isPull: !!isPull },
  }))
}
