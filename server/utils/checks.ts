import type { CheckState, CommitCheck } from '#shared/types/git'

// Commit statuses, as GitHub's: an outside CI posts one per context ("ci/build", "lint") and commit; the newest wins.

/** A commit's checks, by context. */
export function commitChecks(repoId: number, sha: string): CommitCheck[] {
  return all<CommitCheck>(
    `SELECT s.context, s.state, s.description, s.target_url AS targetUrl, u.name AS creator, s.updated_at AS updatedAt
     FROM commit_statuses s LEFT JOIN users u ON u.id = s.creator_id WHERE s.repo_id = ? AND s.sha = ? ORDER BY s.context`,
    repoId,
    sha,
  )
}

/** All of them at once, as GitHub's combined status: failing if one fails, pending if one is, else success. */
export function combinedState(states: CheckState[]): CheckState | null {
  if (!states.length)
    return null
  return states.some(s => s === 'failure' || s === 'error') ? 'failure' : states.includes('pending') ? 'pending' : 'success'
}

/** The combined state of each of these commits that has checks, for lists of commits. */
export function combinedStates(repoId: number, shas: string[]): Record<string, CheckState> {
  if (!shas.length)
    return {}
  const rows = all<{ sha: string, state: CheckState }>(
    `SELECT sha, state FROM commit_statuses WHERE repo_id = ? AND sha IN (${shas.map(() => '?').join(', ')})`,
    repoId,
    ...shas,
  )
  const by = Map.groupBy(rows, r => r.sha)
  return Object.fromEntries([...by].map(([sha, list]) => [sha, combinedState(list.map(r => r.state))!]))
}

/** Why a pull request's head isn't ready for these required checks yet; null: it is. */
export function checksBlock(checks: CommitCheck[], required: string[]) {
  const failed = required.filter(c => ['failure', 'error'].includes(checks.find(x => x.context === c)?.state ?? ''))
  if (failed.length)
    return t('{checks} failed', { checks: listOf(failed) })
  const waiting = required.filter(c => checks.find(x => x.context === c)?.state !== 'success')
  return waiting.length ? t('Waiting for {checks}', { checks: listOf(waiting) }) : null
}

/** Sets a commit's status for one context, the newest winning: an outside CI through the API, or this one's jobs. */
export function setCommitStatus(repoId: number, sha: string, s: { context: string, state: CheckState, description: string, targetUrl: string, creatorId?: number | null }) {
  run(
    `INSERT INTO commit_statuses (repo_id, sha, context, state, description, target_url, creator_id) VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (repo_id, sha, context) DO UPDATE SET state = excluded.state, description = excluded.description,
       target_url = excluded.target_url, creator_id = excluded.creator_id, updated_at = excluded.updated_at`,
    repoId,
    sha,
    s.context,
    s.state,
    s.description.slice(0, 140),
    s.targetUrl,
    s.creatorId ?? null,
  )
  if (s.state === 'success')
    autoMergeAt(repoId, sha)
}
