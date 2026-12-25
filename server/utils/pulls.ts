import type { H3Event } from 'h3'
import type { Access } from '#shared/types/git'
import type { MergeMethod, ProtectionRule, PullDetail, TagRule } from '#shared/types/issues'
import type { SessionUser } from '#shared/types/site'
import type { Hunk } from './hunks'
import type { RepoRow } from './repo'
import { randomBytes } from 'node:crypto'
import { chmodSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

// Pull requests and protected branches. A pull request is an issue (issues.ts) with a pull_requests row; merging
// happens in git without a worktree (git.ts mergeTree, commitTree, rebaseOnto, updateRef).

type Switch = 'allowForcePush' | 'allowDeletion' | 'dropApprovals' | 'ownersApprove' | 'threadsResolved' | 'upToDate'
type RuleRow = Omit<ProtectionRule, Switch | 'requiredChecks'> & Record<Switch, number> & { requiredChecks: string }

/** A repo's protected branches, exact names first: a name wins over a pattern that also matches, as on GitLab. */
export function protectionRules(repoId: number): ProtectionRule[] {
  return all<RuleRow>(
    `SELECT id, pattern, push_level AS pushLevel, merge_level AS mergeLevel, required_approvals AS requiredApprovals,
       allow_force_push AS allowForcePush, allow_deletion AS allowDeletion, required_checks AS requiredChecks,
       drop_approvals AS dropApprovals, owners_approve AS ownersApprove, threads_resolved AS threadsResolved, up_to_date AS upToDate
     FROM protected_branches WHERE repo_id = ? ORDER BY instr(pattern, '*') > 0, pattern`,
    repoId,
  ).map(r => ({
    ...r,
    requiredChecks: JSON.parse(r.requiredChecks) as string[],
    allowForcePush: !!r.allowForcePush,
    allowDeletion: !!r.allowDeletion,
    dropApprovals: !!r.dropApprovals,
    ownersApprove: !!r.ownersApprove,
    threadsResolved: !!r.threadsResolved,
    upToDate: !!r.upToDate,
  }))
}

export const ruleFor = (rules: ProtectionRule[], branch: string) => rules.find(r => matchesPattern(r.pattern, branch))

/** Whether this access reaches a level: 'none' is no one, admins included (they can change the rule). */
const reaches = (access: Access | undefined, level: string) => level !== 'none' && hasAccess(access, level as Access)

/** Whether someone may change a branch straight away (in the browser), as a push would be judged. */
export function canPushTo(repoId: number, access: Access, branch: string) {
  // A pull mirror's branches come from its source only.
  if (one('SELECT 1 FROM repos WHERE id = ? AND mirror_url IS NOT NULL', repoId))
    return false
  const rule = ruleFor(protectionRules(repoId), branch)
  return hasAccess(access, 'write') && (!rule || reaches(access, rule.pushLevel))
}

/** A repo's protected tags, exact names first. */
export function tagRules(repoId: number) {
  return all<TagRule>('SELECT id, pattern, level FROM protected_tags WHERE repo_id = ? ORDER BY instr(pattern, \'*\') > 0, pattern', repoId)
}

/** Whether someone may make, move or delete a tag: a release makes one too. */
export function canTag(repoId: number, access: Access, tag: string) {
  const rule = tagRules(repoId).find(r => matchesPattern(r.pattern, tag))
  return hasAccess(access, 'write') && (!rule || reaches(access, rule.level))
}

/**
 * What git receive-pack needs for one push: core.hooksPath to the app's hooks (written once per start, so they follow
 * the code), this person's rules for this repo in FORGE_RULES, in FORGE_PUSHED the file where post-receive writes what
 * the push changed, for afterPush, and what it answers with the branch's pull request (git.ts postReceiveHook).
 */
let hooksDir = ''
export function receivePackHook(dataDir: string, repo: RepoRow, access: Access, user?: SessionUser) {
  // Absolute: git takes a relative hooksPath from the repository's folder, and would run no hook at all.
  const dir = resolve(dataDir, 'hooks')
  if (hooksDir !== dir) {
    mkdirSync(dir, { recursive: true })
    // Each worker (server/cluster.mjs) writes them once, maybe while another's push runs them: a whole file in by a
    // rename, never a half-written one (git runs an empty pre-receive with sh, which lets everything through).
    const write = (name: string, content: string) => {
      const temp = join(dir, `.${name}.${process.pid}`)
      writeFileSync(temp, content)
      chmodSync(temp, 0o755)
      renameSync(temp, join(dir, name))
    }
    write('pre-receive', preReceiveHook(process.execPath))
    write('post-receive', postReceiveHook())
    hooksDir = dir
  }
  const rules = [
    ...protectionRules(repo.id).map(r => ({ pattern: r.pattern, push: reaches(access, r.pushLevel), force: r.allowForcePush, delete: r.allowDeletion })),
    ...tagRules(repo.id).map(r => ({ tag: true, pattern: r.pattern, push: reaches(access, r.level) })),
  ]
  const pushed = join(tmpdir(), `kova-pushed-${randomBytes(8).toString('hex')}`)
  return { args: ['-c', `core.hooksPath=${dir}`], env: { FORGE_RULES: JSON.stringify(rules), FORGE_PUSHED: pushed, ...pullLinks(dataDir, repo, user) }, pushed }
}

/** Where the branches of a push go as pull requests: the repo, or a fork's upstream if they can see it. */
function pullLinks(dataDir: string, repo: RepoRow, user?: SessionUser): Record<string, string> {
  const upstream = repo.forkId ? repoById(repo.forkId) : undefined
  const into = upstream && accessTo(upstream, user) ? upstream : repo
  const fork = into.id !== repo.id
  const base = fork ? readFileSync(join(repoDir(dataDir, into.owner, into.name)!, 'HEAD'), 'utf8').match(/^ref: refs\/heads\/(\S+)/)?.[1] : ''
  const open = all<{ number: number, head: string }>(
    `SELECT i.number, p.head FROM pull_requests p JOIN issues i ON i.id = p.issue_id
     WHERE i.repo_id = ? AND i.closed_at IS NULL AND ${fork ? 'p.head_repo_id = ?' : '? IS NOT NULL AND p.head_owner IS NULL'} ORDER BY i.number DESC LIMIT 200`,
    into.id,
    repo.id,
  )
  if (into.archivedAt || (fork && !base))
    return {}
  return { FORGE_WEB: `${siteUrl()}/${into.owner}/${into.name}`, FORGE_PULLS: open.map(p => `${p.number}:${p.head}`).join(' '), ...(!repo.pushedAt && !fork && { FORGE_NEW: `${repo.owner}/${repo.name}${repo.private ? ' (private)' : ''}` }), ...(fork && { FORGE_BASE: base!, FORGE_OWNER: `${repo.owner}:` }) }
}

// "Fixes #12", "closes #3", "resolved #9" …
const CLOSING = /\b(?:close[sd]?|fix(?:e[sd])?|resolve[sd]?)(?:\s+(?::\s+)?|:\s+)#(\d+)\b/gi

/** A ref a push changed; a zero SHA for old is a new ref, for sha a deleted one. */
export interface PushedRef { old: string, sha: string, ref: string }

/**
 * After a push (HTTP or SSH) that receive-pack accepted: the repo's pushed time, then each ref it moved (refMoved).
 * Never throws: the push is in either way.
 */
export async function afterPush(dir: string, repo: RepoRow, userId: number | null, pushed: string, options: { ci?: boolean } = {}) {
  run('UPDATE repos SET pushed_at = ? WHERE id = ?', now(), repo.id)
  try {
    const refs: PushedRef[] = (await readFile(pushed, 'utf8').catch(() => ''))
      .split('\n')
      .filter(Boolean)
      .map(line => {
        const [old = '', sha = '', ref = ''] = line.split(' ')
        return { old, sha, ref }
      })
    await rm(pushed, { force: true })
    for (const ref of refs)
      await refMoved(dir, repo, userId, ref, options)
    housekeepSoon(dir)
  }
  catch (error) {
    console.warn(`[push] ${dir}: ${(error as Error).message}`)
  }
}

/**
 * A ref moved, by a push, a merge or an edit in the browser: issues closed by "Fixes #12" in commits that reached the
 * default branch, and a push webhook.
 */
export async function refMoved(dir: string, repo: RepoRow, userId: number | null, moved: PushedRef, { ci = false } = {}) {
  const { old, sha, ref } = moved
  const zero = /^0+$/
  // The commits it brings (SHAs from git itself): since the old one, or for a new branch, those no other branch has.
  const since = zero.test(old) ? ['--not', ...(ref.startsWith('refs/heads/') ? [`--exclude=${ref.slice(11)}`] : []), '--branches'] : [`^${old}`]
  const out = zero.test(sha) ? '' : await git(dir, ['log', '-z', '--format=%H%x1f%an%x1f%ae%x1f%aI%x1f%B', '-n', '500', sha, ...since, '--'])
  const commits = out.split('\0').filter(Boolean).map(line => {
    const [id = '', name = '', email = '', timestamp = '', message = ''] = line.split('\x1F')
    return { id, message: message.trim(), timestamp, author: { name, email } }
  })
  const onDefault = ref === `refs/heads/${await defaultBranch(dir, await listRefs(dir))}`
  if (onDefault) {
    for (const c of commits)
      closeIssues(repo, [...c.message.matchAll(CLOSING)].map(m => Number(m[1])), userId, c.id)
  }
  let pulls: { issueId: number, base: string }[] = []
  if (ref.startsWith('refs/heads/') && !zero.test(old) && !zero.test(sha)) {
    pulls = all<{ issueId: number, base: string }>(
      `SELECT p.issue_id AS issueId, p.base FROM pull_requests p JOIN issues i ON i.id = p.issue_id
       WHERE i.repo_id = ? AND p.head = ? AND p.head_owner IS NULL AND p.merged_at IS NULL AND i.closed_at IS NULL`,
      repo.id,
      ref.slice(11),
    )
    await carryComments(dir, pulls, old, sha).catch(error => console.warn(`[pulls] ${dir}: ${(error as Error).message}`))
    for (const pull of pulls) {
      pullMovedHook(repo, pull.issueId, old, sha, userId)
      autoMergeMoved(repo, pull, sha, userId)
      await dropApprovals(dir, repo, pull.issueId, userId, sha)
      await askCodeOwners(dir, repo, pull.issueId, userId, { head: sha, before: { head: old } })
    }
  }
  if (ref.startsWith('refs/heads/') && zero.test(sha))
    await retargetPulls(dir, repo, ref.slice(11), old, userId)
  // Pull requests from this repo's branch into the repo it's a fork of.
  await forkMoved(repo, moved, userId).catch(error => console.warn(`[forks] ${dir}: ${(error as Error).message}`))
  pushEvent(repo, moved, commits, userId)
  queuePushMirrors(repo.id)
  if (onDefault)
    await refreshSchedules(repo.id, dir).catch(error => console.warn(`[actions] schedules, ${dir}: ${(error as Error).message}`))
  // A CI job's own push (its token) starts no workflows: a workflow that pushes would run forever (GitHub's rule).
  if (!ci)
    await actionsOnRefMoved(dir, repo, userId, moved, commits)
  // One that only waited to be brought up to date. After its CI has begun, so it waits for that.
  const rules = pulls.length ? protectionRules(repo.id) : []
  for (const pull of pulls.filter(p => ruleFor(rules, p.base)?.upToDate))
    void tryAutoMerge(pull.issueId)
}

/** An open pull request for the same branches as one into `base` would be, if there is one: its number. */
export function openPullLike(repoId: number, pull: { head: string, headRepoId: number | null, headOwner: string | null }, base: string) {
  // A deleted fork's leaves no id: its owner's name tells it from this repo's own branch.
  return one<{ number: number }>(
    `SELECT i.number FROM pull_requests p JOIN issues i ON i.id = p.issue_id
     WHERE i.repo_id = ? AND p.head = ? AND p.head_repo_id IS ? AND (p.head_owner IS NULL) = ? AND p.base = ? AND i.closed_at IS NULL`,
    repoId,
    pull.head,
    pull.headRepoId,
    Number(!pull.headOwner),
    base,
  )?.number
}

/**
 * An open pull request asks for its merge into another branch from now on, with a line in its thread saying so. What it
 * changes there may be more than what was approved, and touch files of others.
 */
export async function changeBase(dir: string, repo: RepoRow, issueId: number, from: { name: string, commit: string }, to: string, userId: number | null) {
  transaction(() => {
    run('UPDATE pull_requests SET base = ? WHERE issue_id = ?', to, issueId)
    run('UPDATE issues SET updated_at = ? WHERE id = ?', now(), issueId)
    // No branch has a space in its name.
    run('INSERT INTO comments (issue_id, author_id, body, kind) VALUES (?, ?, ?, \'base\')', issueId, userId, `${from.name} ${to}`)
  })
  await dropApprovals(dir, repo, issueId, userId)
  await askCodeOwners(dir, repo, issueId, userId, { before: { base: from.commit } })
}

/**
 * A branch is gone: the open pull requests into it move to where it was merged (stacked ones: B into A, A into main,
 * once A is merged and deleted), as on GitHub. One whose own branch that is, or with such a pull request open already,
 * stays as it is.
 */
async function retargetPulls(dir: string, repo: RepoRow, branch: string, was: string, userId: number | null) {
  const to = one<{ base: string }>(
    `SELECT p.base FROM pull_requests p JOIN issues i ON i.id = p.issue_id
     WHERE i.repo_id = ? AND p.head = ? AND p.head_owner IS NULL AND p.merged_at IS NOT NULL ORDER BY p.merged_at DESC LIMIT 1`,
    repo.id,
    branch,
  )?.base
  if (!to)
    return
  const pulls = all<{ issueId: number, head: string, headRepoId: number | null, headOwner: string | null }>(
    `SELECT p.issue_id AS issueId, p.head, p.head_repo_id AS headRepoId, p.head_owner AS headOwner FROM pull_requests p JOIN issues i ON i.id = p.issue_id
     WHERE i.repo_id = ? AND p.base = ? AND p.merged_at IS NULL AND i.closed_at IS NULL`,
    repo.id,
    branch,
  )
  for (const pull of pulls) {
    if ((pull.head !== to || pull.headOwner) && !openPullLike(repo.id, pull, to))
      await changeBase(dir, repo, pull.issueId, { name: branch, commit: was }, to, userId)
  }
}

/**
 * A pull request's head moved from `old` to `sha`: its review threads on `old` whose lines this left alone follow them
 * to `sha` (moved by what changed above them), "resolved" and all. The others stay on `old`, which marks them outdated,
 * as GitHub does.
 */
export async function carryComments(dir: string, pulls: { issueId: number, base: string }[], old: string, sha: string) {
  for (const pull of pulls) {
    // A thread (the comments on one line) moves as one, or not at all: by its widest range.
    const threads = all<{ path: string, side: string, line: number, startLine: number }>(
      `SELECT path, side, line, min(coalesce(start_line, line)) AS startLine FROM comments
       WHERE issue_id = ? AND commit_sha = ? AND path IS NOT NULL AND line IS NOT NULL GROUP BY path, side, line`,
      pull.issueId,
      old,
    )
    if (!threads.length)
      continue
    // The deletions side is the merge base's file: it changes only when the branch took in newer base commits.
    const baseSha = await refSha(dir, `refs/heads/${pull.base}`)
    const mergeBase = async (head: string) => baseSha ? (await git(dir, ['merge-base', baseSha, head]).catch(() => '')).trim() : ''
    const [oldBase, newBase] = await Promise.all([mergeBase(old), mergeBase(sha)])
    const diffs = new Map<string, Promise<Hunk[] | null>>()
    const hunks = (a: string, b: string, path: string) => {
      const key = `${a} ${b} ${path}`
      if (!diffs.has(key))
        diffs.set(key, a === b ? Promise.resolve([]) : git(dir, ['diff', '-U0', '--no-color', a, b, '--', path]).then(parseHunks, () => null))
      return diffs.get(key)!
    }
    const moves: { path: string, side: string, line: number, by: number }[] = []
    for (const t of threads) {
      const [a, b] = t.side === 'deletions' ? [oldBase, newBase] : [old, sha]
      const h = a && b ? await hunks(a, b, t.path) : null
      const to = h && moveLines(h, t.startLine, t.line)
      if (to)
        moves.push({ ...t, by: to[1] - t.line })
    }
    // Matched on `old`, so a thread already moved onto another's line isn't moved again.
    transaction(() => {
      for (const m of moves) {
        const thread = [pull.issueId, m.path, m.side, m.line, old]
        run('UPDATE comments SET line = line + ?, start_line = start_line + ?, commit_sha = ? WHERE issue_id = ? AND path = ? AND side = ? AND line = ? AND commit_sha = ?', m.by, m.by, sha, ...thread)
        // OR REPLACE: a head pushed back to an older commit can find a thread of that commit on the line.
        run('UPDATE OR REPLACE resolved_threads SET line = line + ?, commit_sha = ? WHERE issue_id = ? AND path = ? AND side = ? AND line = ? AND commit_sha = ?', m.by, sha, ...thread)
      }
    })
  }
}

/**
 * Closes the open issues (not pull requests) with these numbers, each with a line saying what closed it: `#3` (a pull
 * request) or a commit's SHA.
 */
export function closeIssues(repo: RepoRow, numbers: number[], userId: number | null, by: string) {
  const closed = transaction(() => [...new Set(numbers)].flatMap(number => {
    const fixed = one<{ id: number }>(
      `SELECT i.id FROM issues i WHERE i.repo_id = ? AND i.number = ? AND i.closed_at IS NULL AND i.id NOT IN (SELECT issue_id FROM pull_requests)`,
      repo.id,
      number,
    )
    if (!fixed)
      return []
    run('UPDATE issues SET closed_at = ?, updated_at = ? WHERE id = ?', now(), now(), fixed.id)
    run('INSERT INTO comments (issue_id, author_id, body, kind) VALUES (?, ?, ?, \'closed\')', fixed.id, userId, by)
    return [fixed.id]
  }))
  for (const id of closed)
    issueEvent(repo, id, 'closed', userId)
}

export interface PullRow {
  issueId: number
  head: string
  base: string
  draft: number
  headSha: string | null
  mergeBase: string | null
  mergeSha: string | null
  mergedAt: string | null
  mergedBy: string | null
  /** A fork's pull request: the fork (null once it's deleted), and its owner's name (now, or when it was opened). */
  headRepoId: number | null
  headOwner: string | null
  /** The fork's owner/name now; null while it's no fork's, or the fork is gone. */
  headRepo: string | null
  /** Set to merge once it may (autoMerge.ts): how, by whom, and the head it was set on. */
  autoMerge: MergeMethod | null
  autoMergeBy: number | null
  autoMergeSha: string | null
}

/** SQL for a pull request's fork columns (`p` is pull_requests): the PullRow fields headRepoId, headOwner, headRepo. */
export const FORK_COLUMNS = `p.head_repo_id AS headRepoId,
  coalesce((SELECT o.name FROM repos f JOIN users o ON o.id = f.owner_id WHERE f.id = p.head_repo_id), p.head_owner) AS headOwner,
  (SELECT o.name || '/' || f.name FROM repos f JOIN users o ON o.id = f.owner_id WHERE f.id = p.head_repo_id) AS headRepo`

/** A pull request's head as people read it: the branch, or owner:branch for a fork's. */
export const headLabel = (pull: Pick<PullRow, 'head' | 'headOwner'>) => pull.headOwner ? `${pull.headOwner}:${pull.head}` : pull.head

export function findPull(issueId: number) {
  return one<PullRow>(
    `SELECT p.issue_id AS issueId, p.head, p.base, p.draft, p.head_sha AS headSha, p.merge_base AS mergeBase, p.merge_sha AS mergeSha,
       p.merged_at AS mergedAt, u.name AS mergedBy, p.auto_merge AS autoMerge, p.auto_merge_by AS autoMergeBy, p.auto_merge_sha AS autoMergeSha, ${FORK_COLUMNS}
     FROM pull_requests p LEFT JOIN users u ON u.id = p.merged_by WHERE p.issue_id = ?`,
    issueId,
  )
}

/** A ref's commit, or null. Refs here are refs/heads/<a branch name checked when saved> or refs/pull/<n>/head. */
export async function refSha(dir: string, ref: string) {
  return (await git(dir, ['rev-parse', '--verify', '--quiet', `${ref}^{commit}`]).catch(() => '')).trim() || null
}

/** The commit an open pull request's branch is at; a fork's, as it was last brought here. */
export function headCommit(dir: string, pull: Pick<PullRow, 'issueId' | 'head' | 'headOwner'>) {
  return refSha(dir, pull.headOwner ? `refs/pull/${one<{ number: number }>('SELECT number FROM issues WHERE id = ?', pull.issueId)!.number}/head` : `refs/heads/${pull.head}`)
}

/** The merged pull request a commit came in with, for who may see it: as its merge, or as one of its commits. */
export async function pullOfCommit(dir: string, repoId: number, sha: string, user?: SessionUser) {
  const see = seeConfidential(user)
  const merged = (more: string, ...params: (string | number)[]) => one<{ number: number, title: string, headSha: string, mergeBase: string }>(
    `SELECT i.number, i.title, p.head_sha AS headSha, p.merge_base AS mergeBase FROM pull_requests p JOIN issues i ON i.id = p.issue_id
     WHERE i.repo_id = ? AND p.merged_at IS NOT NULL AND ${more} AND ${see.where}`,
    repoId,
    ...params,
    ...see.params,
  )
  const itself = merged('? IN (p.merge_sha, p.head_sha)', sha)
  if (itself)
    return { number: itself.number, title: itself.title }
  // Every one opened after it has it too, as part of its base: one of its own isn't there yet. The oldest are asked.
  const having = await git(dir, ['for-each-ref', `--contains=${sha}`, '--format=%(refname)', 'refs/pull'], { timeout: 10_000 })
  const numbers = having.split('\n').flatMap(ref => /^refs\/pull\/(\d+)\/head$/.exec(ref)?.[1] ?? []).map(Number).toSorted((a, b) => a - b)
  for (const number of numbers.slice(0, 20)) {
    const pull = merged('i.number = ?', number)
    if (pull && !await git(dir, ['merge-base', '--is-ancestor', sha, pull.mergeBase]).then(() => true, () => false))
      return { number, title: pull.title }
  }
  return null
}

/** Commits on b that aren't on a, and the other way round. */
async function counts(dir: string, a: string, b: string) {
  const [behind = 0, ahead = 0] = (await git(dir, ['rev-list', '--left-right', '--count', `${a}...${b}`])).trim().split(/\s+/).map(Number)
  return { ahead, behind }
}

const changes = memo<string>(256)

/**
 * What someone approves: a pull request's head, the branch it goes into (its name and commit), and what it changes
 * there as a key (too big for one: the head again). No branch has a space in its name.
 */
export async function approvalOf(dir: string, base: string, baseSha: string | null, head: string) {
  const from = baseSha && (await git(dir, ['merge-base', baseSha, head]).catch(() => '')).trim()
  const key = from && await changes(`${dir}\0${from}\0${head}`, async () => {
    const patch = await rangePatch(dir, from, head)
    return patch === null ? head : patchKey(patch)
  })
  return `${head} ${base} ${key || head}`
}

/**
 * Whether an approval is of what the pull request is now: the same commits into the same branch (some of which may have
 * got there another way), or the same change (after a rebase, or with its base merged in).
 */
export function stillApproved(approval: string, now: string) {
  const [[head, base, key], [headNow, baseNow, keyNow]] = [approval.split(' '), now.split(' ')]
  return key === keyNow || (head === headNow && base === baseNow)
}

/**
 * Each reviewer's last word: approved or changes requested. Its author's own reviews don't count, nor one that was
 * dismissed, nor an approval of what it was before: marked so (both stale) or, where a rule asks for that (`now`: its
 * approvalOf), of something else. On an open one, nor what someone said who couldn't review it now: whoever left the
 * organization approves nothing any more, and keeps nothing from going in.
 */
async function reviews(repo: RepoRow, issueId: number, authorId: number | null, { open, now }: { open: boolean, now?: () => Promise<string> }) {
  let rows = all<{ id: number, name: string, kind: string, patch: string | null }>(
    `SELECT u.id, u.name, c.kind, c.patch FROM comments c JOIN users u ON u.id = c.author_id
     WHERE c.issue_id = ? AND c.author_id IS NOT ? AND c.stale = 0 AND c.id = (
       SELECT max(id) FROM comments c2 WHERE c2.issue_id = c.issue_id AND c2.author_id = c.author_id AND c2.kind IN ('approved', 'changes_requested'))`,
    issueId,
    authorId,
  )
  if (open) {
    rows = rows.filter(r => {
      const reviewer = userById(r.id)
      return reviewer && hasAccess(accessTo(repo, reviewer), 'write')
    })
  }
  if (now && rows.some(r => r.kind === 'approved' && r.patch)) {
    const it = await now()
    rows = rows.filter(r => r.kind !== 'approved' || !r.patch || stillApproved(r.patch, it))
  }
  return { approvals: rows.filter(r => r.kind === 'approved').map(r => r.name), changesRequested: rows.filter(r => r.kind === 'changes_requested').map(r => r.name) }
}

/** Where the reviews of each of these pull requests stand, for lists; those no one reviewed or was asked to aren't in it. */
export function reviewStates(issueIds: number[]) {
  const states = new Map<number, 'approved' | 'changes_requested' | 'waiting'>()
  if (!issueIds.length)
    return states
  const list = issueIds.map(() => '?').join(', ')
  // Each reviewer's last word, as in reviews(). ponytail: but for who may still review; ask per person if a list's word
  // on it ever matters.
  const rows = all<{ id: number, kind: string }>(
    `SELECT id, kind FROM (
       SELECT c.issue_id AS id, c.kind, c.stale, row_number() OVER (PARTITION BY c.issue_id, c.author_id ORDER BY c.id DESC) AS nth
       FROM comments c JOIN issues i ON i.id = c.issue_id
       WHERE c.issue_id IN (${list}) AND c.kind IN ('approved', 'changes_requested') AND c.author_id IS NOT i.author_id AND c.author_id IS NOT NULL
     ) WHERE nth = 1 AND stale = 0`,
    ...issueIds,
  )
  for (const { id, kind } of rows) {
    if (kind === 'changes_requested' || !states.has(id))
      states.set(id, kind as 'approved' | 'changes_requested')
  }
  for (const { id } of all<{ id: number }>(`SELECT DISTINCT issue_id AS id FROM review_requests WHERE issue_id IN (${list})`, ...issueIds)) {
    if (states.get(id) !== 'changes_requested')
      states.set(id, 'waiting')
  }
  return states
}

/** Marks a review thread (the comments on one line of a version) resolved by someone. */
export function resolveThread(issueId: number, at: { path: string, side: string, line: number, commitSha: string | null }, userId: number) {
  run('INSERT OR REPLACE INTO resolved_threads (issue_id, path, side, line, commit_sha, user_id) VALUES (?, ?, ?, ?, ?, ?)', issueId, at.path, at.side, at.line, at.commitSha ?? '', userId)
}

/** Review threads (the comments on one line) that no one marked resolved. */
function openThreads(issueId: number) {
  return one<{ n: number }>(
    `SELECT count(*) AS n FROM (
       SELECT DISTINCT path, side, line, coalesce(commit_sha, '') AS sha FROM comments WHERE issue_id = ? AND path IS NOT NULL AND line IS NOT NULL AND pending = 0
     ) c LEFT JOIN resolved_threads t ON t.issue_id = ? AND t.path = c.path AND t.side = c.side AND t.line = c.line AND t.commit_sha = c.sha
     WHERE t.issue_id IS NULL`,
    issueId,
    issueId,
  )!.n
}

export interface PullContext {
  dir: string
  repo: RepoRow
  access: Access
  issue: { id: number, number: number, title: string, body: string, authorId: number | null, closedAt: string | null }
  pull: PullRow
  user?: SessionUser
}

/** Where a pull request stands: its commits now (or when merged), whether it merges cleanly, who may merge it. */
export async function pullDetail({ dir, repo, access, issue, pull, user }: PullContext): Promise<PullDetail> {
  const rules = protectionRules(repo.id)
  const rule = ruleFor(rules, pull.base)
  const merged = !!pull.mergedAt
  // A fork's branch is brought here (refs/pull/<n>/head) if it moved.
  const fromFork = !!pull.headOwner
  const headNow = fromFork
    ? merged ? null : await syncForkPull(dir, issue.number, pull).catch(() => null)
    : await refSha(dir, `refs/heads/${pull.head}`)
  const baseSha = await refSha(dir, `refs/heads/${pull.base}`)
  // A deleted head branch: what refs/pull/<n>/head kept.
  const headSha = merged ? pull.headSha : headNow ?? await refSha(dir, `refs/pull/${issue.number}/head`)
  // Kept current for those who fetch pull requests (git fetch origin pull/7/head).
  if (!merged && headNow && !fromFork)
    await git(dir, ['update-ref', `refs/pull/${issue.number}/head`, headNow]).catch(() => {})
  const mergeBase = merged ? pull.mergeBase : headSha && baseSha ? (await git(dir, ['merge-base', baseSha, headSha]).catch(() => '')).trim() || null : null
  const { ahead, behind } = merged && headSha && mergeBase
    ? { ahead: (await counts(dir, mergeBase, headSha)).ahead, behind: 0 }
    : headSha && baseSha ? await counts(dir, baseSha, headSha) : { ahead: 0, behind: 0 }

  let state: PullDetail['state']
  let conflicts: string[] = []
  if (merged) {
    state = 'merged'
  }
  else if (issue.closedAt) {
    state = 'closed'
  }
  else if (!headNow || !baseSha) {
    state = 'gone'
  }
  else if (!ahead) {
    state = 'empty'
  }
  else {
    conflicts = (await mergeTree(dir, baseSha, headNow)).conflicts
    state = conflicts.length ? 'conflicts' : 'clean'
  }

  const { approvals, changesRequested } = await reviews(repo, issue.id, issue.authorId, {
    open: !merged && !issue.closedAt,
    now: !merged && headSha && rule?.dropApprovals ? () => approvalOf(dir, pull.base, baseSha, headSha) : undefined,
  })
  const asked = askedReviewers(issue.id)
  const requiredApprovals = rule?.requiredApprovals ?? 0
  const checks = headSha ? commitChecks(repo.id, headSha) : []
  const requiredChecks = rule?.requiredChecks ?? []
  const mergeLevel = rule?.mergeLevel ?? 'write'
  const open = state === 'clean' || state === 'conflicts'
  const missingOwners = open && rule?.ownersApprove ? await ownersMissing(dir, repo, issue.authorId, approvals, baseSha!, headSha!) : []
  const threads = open && rule?.threadsResolved ? openThreads(issue.id) : 0
  const outdated = open && !!rule?.upToDate && behind > 0
  /** What time brings: approvals, checks and the rest its base branch asks for. */
  const waitsFor = () => {
    if (changesRequested.length && (requiredApprovals || rule?.ownersApprove))
      return t('{people} asked for changes', { people: listOf(changesRequested) })
    if (approvals.length < requiredApprovals)
      return t('It needs {count} more approval | It needs {count} more approvals', { count: requiredApprovals - approvals.length })
    if (missingOwners.length)
      return t('It needs an approval from {owners}, whose files it changes', { owners: listOf(missingOwners.map(o => o.join(' / '))) })
    if (threads)
      return t('{count} review thread is still open | {count} review threads are still open', { count: threads })
    if (outdated)
      return t('It has to be brought up to date with {base} first', { base: pull.base })
    return checksBlock(checks, requiredChecks)
  }
  const blocks = () => {
    const { base } = pull
    if (!user)
      return t('Sign in to merge')
    if (repo.mirrorUrl)
      return t('A mirror: its branches come from {url}', { url: repo.mirrorUrl })
    if (!hasAccess(access, mergeLevel))
      return { write: t('Only people with write access can merge into {base}', { base }), maintain: t('Only maintainers can merge into {base}', { base }), admin: t('Only admins can merge into {base}', { base }) }[mergeLevel]
    switch (state) {
      case 'conflicts': return t('It has conflicts with the base branch')
      case 'gone': return t('A branch it needs was deleted')
      case 'empty': return t('Nothing to merge: the base already has these commits')
      case 'merged': return t('It\'s merged')
      case 'closed': return t('It\'s closed')
    }
    return pull.draft ? t('It\'s still a draft') : waitsFor()
  }
  // Checks no rule asks for count too, once someone wants it merged after them.
  const waits = state === 'clean' && !pull.draft && (!!waitsFor() || checks.some(c => c.state === 'pending'))
  const headRule = ruleFor(rules, pull.head)
  // ponytail: a fork's branch is its owner's to delete, in the fork.
  const mayGo = !fromFork && pull.head !== await defaultBranch(dir, await listRefs(dir)) && (!headRule || headRule.allowDeletion)
  return {
    head: pull.head,
    headOwner: pull.headOwner,
    headRepo: pull.headRepo,
    base: pull.base,
    draft: !!pull.draft,
    mergedAt: pull.mergedAt,
    headSha,
    baseSha,
    mergeBase,
    ahead,
    behind,
    state,
    conflicts,
    mergeSha: pull.mergeSha,
    mergedBy: pull.mergedBy,
    approvals,
    changesRequested,
    // Asked again after a review: waiting for the next one.
    reviewers: [
      ...asked.map(name => ({ name, state: 'waiting' as const })),
      ...approvals.filter(name => !asked.includes(name)).map(name => ({ name, state: 'approved' as const })),
      ...changesRequested.filter(name => !asked.includes(name)).map(name => ({ name, state: 'changes_requested' as const })),
    ].sort((a, b) => a.name.localeCompare(b.name)),
    requiredApprovals,
    missingOwners,
    openThreads: threads,
    outdated,
    // ponytail: a fork's branch is its owner's to update, in the fork ("Sync fork").
    canUpdate: state === 'clean' && behind && !fromFork && user && canPushTo(repo.id, access, pull.head) ? { rebase: !headRule || headRule.allowForcePush } : null,
    checks,
    requiredChecks,
    heldRuns: fromFork && !merged ? heldRuns(issue.id).map(r => ({ number: r.number, name: r.name })) : [],
    blocked: blocks(),
    autoMerge: pull.autoMerge && !merged ? { method: pull.autoMerge, by: pull.autoMergeBy ? userById(pull.autoMergeBy)?.name ?? null : null } : null,
    canAutoMerge: waits && !!user && !repo.mirrorUrl && hasAccess(access, mergeLevel),
    canDismiss: hasAccess(access, 'maintain') && !merged && !issue.closedAt,
    canReview: !!user && user.id !== issue.authorId && hasAccess(access, 'write') && !merged && !issue.closedAt,
    canDeleteBranch: mayGo && (merged || !!issue.closedAt) && !!headNow && hasAccess(access, 'write'),
    mergeMethods: mergeMethods(repo),
    reviewedSha: merged || !mergeBase ? null : await reviewedHead(dir, issue.id, user?.id, headSha),
    deletesBranch: mayGo && !merged && !!repo.deleteMerged && !usedElsewhere(repo.id, issue.id, pull.head),
  }
}

/**
 * The head someone last reviewed a pull request at, if it isn't the one it has now. Null as well once git has cleaned it
 * up (weeks after a force-push replaced it). ponytail: a ref of its own would keep it.
 */
async function reviewedHead(dir: string, issueId: number, userId: number | undefined, headSha: string | null) {
  const seen = userId ? one<{ sha: string }>('SELECT sha FROM reviewed_heads WHERE issue_id = ? AND user_id = ?', issueId, userId)?.sha : undefined
  return seen && seen !== headSha ? refSha(dir, seen) : null
}

/**
 * Where a diff of only what changed since someone's last review starts: what they saw, brought onto the base the pull
 * request has now, so what the base alone brought isn't in it, nor what a rebase moved. Where that conflicts, what they
 * saw as it was.
 */
export async function sinceReview(dir: string, { reviewedSha, mergeBase }: PullDetail) {
  // Without a shared history (the branch was replaced by an unrelated one) git merges nothing.
  return reviewedSha && ((await mergeTree(dir, mergeBase!, reviewedSha).catch(() => null))?.tree ?? reviewedSha)
}

/** Refuses a verdict on a pull request that got new commits since the page (`seen`: the head it showed). */
export function stillAt({ headSha }: PullDetail, seen?: string) {
  if (seen && headSha && seen !== headSha)
    throw createError({ statusCode: 409, message: t('New commits came in the meantime: look at them first') })
}

export const MERGE_METHODS = ['merge', 'squash', 'rebase'] as const

/** How a repo merges its pull requests, the way it prefers first. */
export function mergeMethods(repo: Pick<RepoRow, 'mergeMethods'>) {
  return repo.mergeMethods.split(' ') as MergeMethod[]
}

/** Another open pull request comes from this branch, or goes into it. */
function usedElsewhere(repoId: number, issueId: number, branch: string) {
  return !!one(
    `SELECT 1 FROM pull_requests p JOIN issues i ON i.id = p.issue_id
   WHERE i.repo_id = ? AND i.id != ? AND i.closed_at IS NULL AND (p.base = ? OR (p.head = ? AND p.head_owner IS NULL))`,
    repoId,
    issueId,
    branch,
    branch,
  )
}

/**
 * What the commit of a merge says unless someone writes it themselves: the pull request it was, or squashed its title,
 * its commits' and everyone else who wrote them. '' when rebased: its commits keep their own.
 */
export async function mergeMessage({ dir, issue, pull }: Pick<PullContext, 'dir' | 'issue' | 'pull'>, method: MergeMethod, mergeBase: string, head: string) {
  if (method === 'rebase')
    return ''
  if (method === 'merge')
    return `Merge pull request #${issue.number} from ${headLabel(pull)}\n\n${issue.title}\n` // i18n: a commit message, worded as git words it
  const author = pullAuthor(issue.authorId)
  const format = '%s%x1f%aN <%aE>%x1f%(trailers:key=Co-authored-by,valueonly,unfold,separator=%x1f)'
  const commits = (await git(dir, ['log', '--reverse', '--no-merges', `--format=${format}`, `${mergeBase}..${head}`])).split('\n').filter(Boolean).map(l => l.split('\x1F'))
  const email = (person: string) => /<([^<>]+)>\s*$/.exec(person)?.[1]!.toLowerCase()
  const others = new Map(commits.flatMap(([, ...people]) => people).map(p => [email(p), p.trim()] as const).filter(([mail]) => mail && mail !== author?.email.toLowerCase()))
  return `${issue.title} (#${issue.number})\n\n${commits.map(([subject]) => `* ${subject}\n`).join('')}${others.size ? `\n${[...others.values()].map(p => `Co-authored-by: ${p}\n`).join('')}` : ''}` // i18n: a commit message, worded as git words it
}

/** Whoever opened a pull request, as git names an author. */
function pullAuthor(id: number | null) {
  return id ? one<{ name: string, email: string }>(`SELECT coalesce(nullif(full_name, ''), name) AS name, email FROM users WHERE id = ?`, id) : undefined
}

/**
 * Merges a pull request into its base: a merge commit, one squashed commit, or its commits rebased on top. Checked
 * again first (someone may have pushed); the base moves only if it's still where it was. Closes the issues it says it
 * fixes. `seen`: the head it was looked at; `message`: the commit's, instead of mergeMessage's.
 */
export async function mergePull(context: PullContext & { user: SessionUser }, method: MergeMethod, { seen, message }: { seen?: string, message?: string } = {}) {
  const { dir, repo, issue, pull, user } = context
  if (!mergeMethods(repo).includes(method))
    throw createError({ statusCode: 409, message: t('Pull requests don\'t merge that way here: {methods}', { methods: mergeMethods(repo).join(', ') }) })
  const detail = await pullDetail(context)
  stillAt(detail, seen)
  if (detail.blocked)
    throw createError({ statusCode: 409, message: detail.blocked })
  const base = detail.baseSha!
  const head = detail.headSha!
  const mergeBase = detail.mergeBase!
  const me = { name: user.fullName || user.name, email: user.email }
  // Brought as it was pushed (syncForkPull); once more, as from here on the fork may go.
  const fork = pull.headRepoId ? repoById(pull.headRepoId) : undefined
  if (fork)
    await bringLfs(dir, fork, head)
  let sha: string | undefined
  if (method === 'rebase') {
    sha = await rebaseOnto(dir, pull.base, mergeBase, head, me)
    if (!sha)
      throw createError({ statusCode: 409, message: t('Its commits don\'t apply on the base one by one: merge or squash instead') })
  }
  else {
    const { tree } = await mergeTree(dir, base, head)
    const words = message?.trim() || await mergeMessage(context, method, mergeBase, head)
    sha = method === 'squash'
      ? await commitTree(dir, tree!, [base], words, pullAuthor(issue.authorId) ?? me, me)
      : await commitTree(dir, tree!, [base, head], words, me)
  }
  // "Fixes #12" counts once it's on the default branch (GitHub's rule), as for a push.
  const onDefault = pull.base === await defaultBranch(dir, await listRefs(dir))
  const messages = onDefault ? await git(dir, ['log', '--format=%B', `${mergeBase}..${head}`]).catch(() => '') : ''
  const fixes = onDefault ? [...`${issue.title}\n${issue.body}\n${messages}`.matchAll(CLOSING)].map(m => Number(m[1])) : []
  // Nothing slow between the branch moving and the database saying so: who looks in between sees an open pull request
  // with nothing left to merge.
  await updateRef(dir, `refs/heads/${pull.base}`, sha, base).catch(() => {
    throw createError({ statusCode: 409, message: t('{base} moved while merging: try again', { base: pull.base }) })
  })

  transaction(() => {
    run('UPDATE pull_requests SET head_sha = ?, base_sha = ?, merge_base = ?, merge_sha = ?, merged_at = ?, merged_by = ? WHERE issue_id = ?', head, base, mergeBase, sha, now(), user.id, issue.id)
    run('UPDATE issues SET closed_at = ?, updated_at = ? WHERE id = ?', now(), now(), issue.id)
    run('INSERT INTO comments (issue_id, author_id, body, kind) VALUES (?, ?, ?, \'merged\')', issue.id, user.id, method)
    run('UPDATE repos SET pushed_at = ? WHERE id = ?', now(), repo.id)
    closeIssues(repo, fixes, user.id, `#${issue.number}`)
  })
  issueEvent(repo, issue.id, 'closed', user.id)
  await refMoved(dir, repo, user.id, { old: base, sha, ref: `refs/heads/${pull.base}` }).catch(() => {})
  // Its commits stay (refs/pull/<n>/head). One that got more since the merge started stays as it is.
  if (detail.deletesBranch) {
    await deleteRef(dir, `refs/heads/${pull.head}`, head)
      .then(() => refMoved(dir, repo, user.id, { old: head, sha: '0'.repeat(head.length), ref: `refs/heads/${pull.head}` }))
      .catch(() => {})
  }
  return { sha }
}

/**
 * Brings the base's new commits into a pull request's branch: by a merge commit, or its commits rebased onto the base.
 * In a user's name, who may push to it.
 */
export async function updatePull(context: PullContext & { user: SessionUser }, method: 'merge' | 'rebase') {
  const { dir, repo, pull, user } = context
  const { canUpdate, behind, state, headSha, baseSha, mergeBase } = await pullDetail(context)
  if (state === 'conflicts')
    throw createError({ statusCode: 409, message: t('It has conflicts with the base branch') })
  if (!behind || state !== 'clean')
    throw createError({ statusCode: 409, message: t('There is nothing to update') })
  if (!canUpdate || (method === 'rebase' && !canUpdate.rebase))
    throw createError({ statusCode: 403, message: t('You can\'t change {head} here', { head: headLabel(pull) }) })
  const me = { name: user.fullName || user.name, email: user.email }
  const head = headSha!
  const base = baseSha!
  let sha: string | undefined
  if (method === 'rebase') {
    sha = await rebaseOnto(dir, pull.base, mergeBase!, head, me)
    if (!sha)
      throw createError({ statusCode: 409, message: t('Its commits don\'t apply on the base one by one: merge the base into it instead') })
  }
  else {
    const { tree } = await mergeTree(dir, head, base)
    sha = await commitTree(dir, tree!, [head, base], `Merge branch '${pull.base}' into ${pull.head}`, me) // i18n: a commit message, worded as git words it
  }
  await updateRef(dir, `refs/heads/${pull.head}`, sha, head).catch(() => {
    throw createError({ statusCode: 409, message: t('{head} moved meanwhile: try again', { head: pull.head }) })
  })
  run('UPDATE repos SET pushed_at = ? WHERE id = ?', now(), repo.id)
  await refMoved(dir, repo, user.id, { old: head, sha, ref: `refs/heads/${pull.head}` }).catch(() => {})
  return { sha }
}

/** A new pull request (its branches checked already) with refs/pull/<n>/head, and the event. Its number. */
export async function createPull(dir: string, repo: RepoRow, authorId: number, pr: { title: string, body: string, head: { name: string, commit: string, fork?: RepoRow | null }, base: string, draft?: boolean }) {
  const { number, id } = transaction(() => {
    const next = nextNumber(repo.id)
    const id = insert('INSERT INTO issues (repo_id, number, title, body, author_id) VALUES (?, ?, ?, ?, ?)', repo.id, next, pr.title, pr.body, authorId)
    run('INSERT INTO pull_requests (issue_id, head, base, draft, head_repo_id, head_owner) VALUES (?, ?, ?, ?, ?, ?)', id, pr.head.name, pr.base, pr.draft ? 1 : 0, pr.head.fork?.id ?? null, pr.head.fork?.owner ?? null)
    return { number: next, id }
  })
  await git(dir, ['update-ref', `refs/pull/${number}/head`, pr.head.commit])
  issueEvent(repo, id, 'opened', authorId)
  if (!pr.draft)
    await askCodeOwners(dir, repo, id, authorId)
  return number
}

/** The pull request named by the route's :number, as openIssue opens an issue; 404 for an issue that isn't one. */
export async function openPull(event: H3Event, need: Access = 'read') {
  const opened = await openIssue(event, need)
  const pull = findPull(opened.issue.id)
  if (!pull)
    throw createError({ statusCode: 404, message: t('No such pull request') })
  const { dir, repo, access, issue } = opened
  return { ...opened, pull, context: { dir, repo, access, issue, pull, user: event.context.user } as PullContext }
}

/** A branch by exact name (no ref expressions), or a 404 naming it. */
export async function openBranch(dir: string, name: string) {
  const ref = (await listRefs(dir)).find(r => r.kind === 'branch' && r.name === name)
  if (!ref)
    throw createError({ statusCode: 404, message: t('No branch {name}', { name }) })
  return ref
}

/** Where a commit made in the browser goes: the branch it's for, or a new one from it; refused where it may not. */
export async function openTarget(dir: string, repo: RepoRow, access: Access, branch: string, newBranch?: string) {
  if (newBranch && ((await listRefs(dir)).some(r => r.kind === 'branch' && r.name === newBranch) || !await isRefName(`refs/heads/${newBranch}`)))
    throw createError({ statusCode: 400, message: t('{newBranch} exists or can\'t be a branch\'s name', { newBranch }) })
  const target = newBranch || branch
  if (!canPushTo(repo.id, access, target))
    throw createError({ statusCode: 403, message: t('{target} is protected: commit to a new branch and open a pull request', { target }) })
  return target
}

// ponytail: past this a diff says it's too big; per-file patches on demand if huge pull requests matter.
const MAX_PATCH = 8 * 1024 * 1024

/** The diff from the merge base to the head, as a pull request shows it; null when too big. */
export async function rangePatch(dir: string, from: string, to: string, args: string[] = []) {
  return git(dir, ['diff', ...args, '--full-index', '--find-renames', '--no-color', '--no-ext-diff', '--no-textconv', from, to], { maxBuffer: MAX_PATCH })
    .catch((error: { code?: string }) => {
      if (error.code === 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER')
        return null
      throw error
    })
}

/** `?w=1`, GitHub's: a diff without what only spaces changed. */
export const spaceArgs = (event: H3Event) => getQuery(event).w === '1' ? ['--ignore-all-space'] : []

/** A range's diff as a page shows it: with what the reader asked for (?w), and which files a program wrote. */
export async function shownPatch(event: H3Event, dir: string, from: string, to: string) {
  const [patch, generated] = await Promise.all([rangePatch(dir, from, to, spaceArgs(event)), generatedFiles(dir, to, ['diff', from, to])])
  return { patch, generated }
}
