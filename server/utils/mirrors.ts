import type { Remote } from './git'
import type { RepoRow } from './repo'
import { existsSync } from 'node:fs'
import { join } from 'node:path'

/**
 * A pull mirror catches up with its source: fetched, then each ref that moved goes through refMoved (the feed,
 * webhooks, "Fixes #12"). What went wrong is kept on the repo for its settings to show; it never throws.
 */
export async function syncMirror(repo: RepoRow) {
  const dir = repoDir(useRuntimeConfig().dataDir, repo.owner, repo.name)
  if (!repo.mirrorUrl || !dir)
    return
  const refs = (list: readonly { full: string, commit: string }[]) => new Map(list.map(r => [r.full, r.commit]))
  let before: Map<string, string>
  try {
    before = refs(await listRefs(dir))
    await fetchMirror(dir, repo.mirrorUrl, { internal: !!repo.mirrorInternal })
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
  // Its Git LFS files, before anything runs on the new commits: of what moved, or all of them if it never was looked
  // through or the last round failed.
  const everything = !!repo.mirrorError || !existsSync(join(dir, 'lfs'))
  const since = { moved: moved.flatMap(ref => after.get(ref) ?? []), before: [...new Set(before.values())] }
  if (everything || since.moved.length)
    await mirrorLfs(repo.id, dir, repo.mirrorUrl, { internal: !!repo.mirrorInternal }, everything ? undefined : since)
  for (const ref of moved)
    await refMoved(dir, repo, null, { old: before.get(ref) ?? zero, sha: after.get(ref) ?? zero, ref }).catch(() => {})
}

/** A mirror's Git LFS files. Until they're all here it says so, and its next round looks for all of them: after a restart too. */
export async function mirrorLfs(repoId: number, dir: string, url: string, remote: Remote, since?: Parameters<typeof copyLfs>[3]) {
  const say = (text: string | null) => run('UPDATE repos SET mirror_error = ? WHERE id = ?', text, repoId)
  say(t('Its Git LFS files are still on their way'))
  say(await copyLfs(dir, url, remote, since).then(() => null, (error: Error) => error.message))
}

export interface PushMirrorRow { id: number, url: string, username: string, password: string, internal: number, lfs: number }

/** Pushes the repo to its push mirrors (or the one `id`), one at a time; what went wrong is kept on each. Never throws. */
export async function pushMirrors(repo: RepoRow, id?: number) {
  const dir = repoDir(useRuntimeConfig().dataDir, repo.owner, repo.name)
  const mirrors = all<PushMirrorRow>('SELECT id, url, username, password, internal, lfs FROM push_mirrors WHERE repo_id = ? AND (? IS NULL OR id = ?)', repo.id, id ?? null, id ?? null)
  for (const m of mirrors) {
    const remote: Remote = { internal: !!m.internal, auth: m.password ? { username: m.username || 'git', password: m.password } : undefined }
    const failed = (error: Error) => error.message
    // Its Git LFS files before the commits that need them. If they don't go, the code still does, where it's taken so.
    const files = existsSync(join(dir!, 'lfs')) ? await sendCopyLfs(dir!, m.url, remote, m.lfs ? await remoteTips(m.url, remote) : []).then(() => null, failed) : null
    const error = await pushToMirror(dir!, m.url, remote).then(() => null, failed)
    run('UPDATE push_mirrors SET synced_at = ?, error = ?, lfs = ? WHERE id = ?', now(), error ?? files, error || files ? 0 : 1, m.id)
  }
}

/**
 * As pushMirrors, for someone who waits: whether it was done within 20 s. It goes on either way: a proxy gives up on an
 * answer after a minute or so, and a first push with big files takes longer.
 */
export function pushMirrorNow(repo: RepoRow, id: number) {
  return Promise.race([pushMirrors(repo, id).then(() => true), new Promise<boolean>(resolve => setTimeout(resolve, 20_000, false).unref())])
}

// After refs move, the push mirrors get them a few seconds later: once for a push of many branches.
// ponytail: a push landing while one runs starts a second alongside; both force the same refs, the later wins.
const queued = new Map<number, ReturnType<typeof setTimeout>>()
export function queuePushMirrors(repoId: number) {
  if (!one('SELECT 1 FROM push_mirrors WHERE repo_id = ? LIMIT 1', repoId))
    return
  clearTimeout(queued.get(repoId))
  queued.set(repoId, setTimeout(() => {
    queued.delete(repoId)
    const repo = repoById(repoId)
    if (repo)
      pushMirrors(repo)
  }, 5000))
}
