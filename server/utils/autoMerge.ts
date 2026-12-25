import type { MergeMethod } from '#shared/types/issues'
import type { RepoRow } from './repo'

// Pull requests set to merge by themselves once their approvals and checks are in (GitHub's auto-merge, GitLab's
// "merge when pipeline succeeds"): in the name of whoever set it, with that person's rights at that moment. Tried when
// a check, a review, a draft or the setting itself changes; mergePull checks it all again. ponytail: with checks no rule
// requires, an outside CI that says "pending" late could be overtaken; requiring them (branch protection) rules that out.

/** Sets it, on the head it has now; or, with no method, takes it off. */
export function setAutoMerge(issueId: number, method: MergeMethod | null, userId: number | null = null, headSha: string | null = null) {
  run('UPDATE pull_requests SET auto_merge = ?, auto_merge_by = ?, auto_merge_sha = ? WHERE issue_id = ? AND merged_at IS NULL', method, method && userId, method && headSha, issueId)
}

/**
 * New commits came to a pull request set to merge. From someone who could merge it themselves it stays set, now on
 * those; from anyone else (a fork's owner) it's off: what was agreed to isn't what would go in.
 */
export function autoMergeMoved(repo: RepoRow, pull: { issueId: number, base: string }, sha: string, userId: number | null) {
  const user = userId ? userById(userId) : undefined
  const rule = ruleFor(protectionRules(repo.id), pull.base)
  if (user && hasAccess(accessTo(repo, user), rule?.mergeLevel ?? 'write'))
    run('UPDATE pull_requests SET auto_merge_sha = ? WHERE issue_id = ? AND auto_merge IS NOT NULL', sha, pull.issueId)
  else
    setAutoMerge(pull.issueId, null)
}

/** Merges it if it's set to, and may now. Never throws: it stays set, for the next time something changes. */
export async function tryAutoMerge(issueId: number) {
  const pull = findPull(issueId)
  const user = pull?.autoMergeBy ? userById(pull.autoMergeBy) : undefined
  const issue = one<{ id: number, repoId: number, number: number, title: string, body: string, authorId: number | null, closedAt: string | null }>(
    'SELECT id, repo_id AS repoId, number, title, body, author_id AS authorId, closed_at AS closedAt FROM issues WHERE id = ?',
    issueId,
  )
  const repo = issue && repoById(issue.repoId)
  if (!pull?.autoMerge || !user || !issue || issue.closedAt || !repo || repo.archivedAt)
    return
  const access = accessTo(repo, user)
  const dir = repoDir(useRuntimeConfig().dataDir, repo.owner, repo.name)
  if (!access || !dir)
    return
  const context = { dir, repo, access, issue, pull, user }
  try {
    const now = await pullDetail(context)
    // Commits that came in some way autoMergeMoved didn't see.
    if (now.headSha && now.headSha !== pull.autoMergeSha)
      return setAutoMerge(issueId, null)
    if (!now.blocked && now.checks.every(c => c.state === 'success'))
      await mergePull(context, mergeMethods(repo).find(m => m === pull.autoMerge) ?? mergeMethods(repo)[0]!)
  }
  catch (error) {
    console.warn(`[auto-merge] ${repo.owner}/${repo.name}#${issue.number}: ${(error as Error).message}`)
  }
}

/** A check of this commit passed: the pull requests waiting for it. */
export function autoMergeAt(repoId: number, sha: string) {
  for (const { id } of all<{ id: number }>('SELECT p.issue_id AS id FROM pull_requests p JOIN issues i ON i.id = p.issue_id WHERE p.auto_merge IS NOT NULL AND p.auto_merge_sha = ? AND i.repo_id = ?', sha, repoId))
    void tryAutoMerge(id)
}

/** On start: those whose last check came in as the server went down. */
export async function autoMergeAll() {
  for (const { id } of all<{ id: number }>('SELECT issue_id AS id FROM pull_requests WHERE auto_merge IS NOT NULL AND merged_at IS NULL'))
    await tryAutoMerge(id)
}
