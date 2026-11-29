import type { RepoRow } from './repo'

/**
 * A pull mirror catches up with its source: fetched, then each ref that moved goes through refMoved (the feed,
 * webhooks, "Fixes #12"). What went wrong is kept on the repo for its settings to show; it never throws.
 */
export async function syncMirror(repo: RepoRow) {
  const dir = repoDir(useRuntimeConfig().dataDir, repo.owner, repo.name)
  if (!repo.mirrorUrl || !dir)
    return
  const refs = (list: { full: string, commit: string }[]) => new Map(list.map(r => [r.full, r.commit]))
  const before = refs(await listRefs(dir))
  try {
    await fetchMirror(dir, repo.mirrorUrl)
    run('UPDATE repos SET mirror_synced_at = ?, mirror_error = NULL WHERE id = ?', now(), repo.id)
  }
  catch (error) {
    run('UPDATE repos SET mirror_synced_at = ?, mirror_error = ? WHERE id = ?', now(), (error as Error).message, repo.id)
    return
  }
  const after = refs(await listRefs(dir))
  const zero = '0'.repeat(40)
  const moved = [...new Set([...before.keys(), ...after.keys()])].filter(ref => before.get(ref) !== after.get(ref))
  if (moved.length)
    run('UPDATE repos SET pushed_at = ? WHERE id = ?', now(), repo.id)
  for (const ref of moved)
    await refMoved(dir, repo, null, { old: before.get(ref) ?? zero, sha: after.get(ref) ?? zero, ref }).catch(() => {})
}
