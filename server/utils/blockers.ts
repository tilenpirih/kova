import type { LinkedIssue } from '#shared/types/issues'
import type { RepoRow } from './repo'

// "Blocked by": an issue that waits for others, in its repo or another one. Nothing is enforced: lists and boards mark
// it until those are closed.

/** SQL: whether the issue `i` waits for one that's still open. */
export const BLOCKED = `(i.closed_at IS NULL AND EXISTS (SELECT 1 FROM issue_blockers b JOIN issues bi ON bi.id = b.blocked_by WHERE b.issue_id = i.id AND bi.closed_at IS NULL))`

/** What an issue waits for (`by`), or what waits for it: those the viewer can see, open ones first. */
export function linkedIssues(issueId: number, which: 'by' | 'blocks', user?: SessionUser): LinkedIssue[] {
  const [repos, issues] = [visibleRepos(user), seeConfidential(user)]
  const [here, there] = which === 'by' ? ['issue_id', 'blocked_by'] : ['blocked_by', 'issue_id']
  return all<{ id: number, repo: string, number: number, title: string, closed: number, merged: number, isPull: number }>(
    `SELECT i.id, o.name || '/' || r.name AS repo, i.number, i.title, i.closed_at IS NOT NULL AS closed, p.merged_at IS NOT NULL AS merged, p.issue_id IS NOT NULL AS isPull
     FROM issue_blockers b JOIN issues i ON i.id = b.${there} JOIN repos r ON r.id = i.repo_id JOIN users o ON o.id = r.owner_id LEFT JOIN pull_requests p ON p.issue_id = i.id
     WHERE b.${here} = ? AND ${repos.where} AND ${issues.where} ORDER BY closed, b.created_at LIMIT 100`,
    issueId,
    ...repos.params,
    ...issues.params,
  ).map(({ closed, merged, isPull, ...i }) => ({ ...i, isPull: !!isPull, state: merged ? 'merged' : closed ? 'closed' : 'open' }))
}

/** An issue waits for the one `reference` names (#12, owner/name#12 or its address), if the viewer can see that. */
export function addBlocker(repo: RepoRow, issueId: number, reference: string, user: SessionUser) {
  const named = issuesIn(/^\d+$/.test(reference) ? `#${reference}` : reference, siteUrl())[0]
  const at = named?.repo?.lastIndexOf('/') ?? 0
  const target = named?.repo ? findRepoOrMoved(named.repo.slice(0, at), named.repo.slice(at + 1)) : repo
  const blocker = named && target && accessTo(target, user) ? one<{ id: number }>('SELECT id FROM issues WHERE repo_id = ? AND number = ?', target.id, named.number) : undefined
  if (!blocker || !canSeeConfidential(user, blocker.id))
    throw createError({ statusCode: 404, message: t('No such issue') })
  // Round in a circle, none of them could ever start.
  const waits = one(
    `WITH RECURSIVE waits(id) AS (SELECT ? UNION SELECT b.blocked_by FROM issue_blockers b JOIN waits w ON b.issue_id = w.id)
     SELECT 1 FROM waits WHERE id = ?`,
    blocker.id,
    issueId,
  )
  if (waits)
    throw createError({ statusCode: 400, message: blocker.id === issueId ? t('An issue can\'t wait for itself') : t('That one waits for this one already') })
  run('INSERT OR IGNORE INTO issue_blockers (issue_id, blocked_by) VALUES (?, ?)', issueId, blocker.id)
}
