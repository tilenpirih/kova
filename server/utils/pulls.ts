import type { H3Event } from 'h3'
import type { Access } from '#shared/types/git'
import type { ProtectionRule, PullDetail } from '#shared/types/issues'
import type { SessionUser } from '#shared/types/site'
import type { Hunk } from './hunks'
import type { RepoRow } from './repo'
import { randomBytes } from 'node:crypto'
import { chmodSync, mkdirSync, renameSync, writeFileSync } from 'node:fs'
import { readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

// Pull requests and protected branches. A pull request is an issue (issues.ts) with a pull_requests row; merging
// happens in git without a worktree (git.ts mergeTree, commitTree, rebaseOnto, updateRef).

type RuleRow = Omit<ProtectionRule, 'allowForcePush' | 'allowDeletion' | 'requiredChecks'> & { allowForcePush: number, allowDeletion: number, requiredChecks: string }

/** A repo's protected branches, exact names first: a name wins over a pattern that also matches, as on GitLab. */
export function protectionRules(repoId: number): ProtectionRule[] {
  return all<RuleRow>(
    `SELECT id, pattern, push_level AS pushLevel, merge_level AS mergeLevel, required_approvals AS requiredApprovals,
       allow_force_push AS allowForcePush, allow_deletion AS allowDeletion, required_checks AS requiredChecks
     FROM protected_branches WHERE repo_id = ? ORDER BY instr(pattern, '*') > 0, pattern`,
    repoId,
  ).map(r => ({ ...r, allowForcePush: !!r.allowForcePush, allowDeletion: !!r.allowDeletion, requiredChecks: JSON.parse(r.requiredChecks) as string[] }))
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

/**
 * What git receive-pack needs for one push: core.hooksPath to the app's hooks (written once per start, so they follow
 * the code), this person's rules for this repo in FORGE_RULES, and in FORGE_PUSHED the file where post-receive writes
 * what the push changed, for afterPush.
 */
let hooksDir = ''
export function receivePackHook(dataDir: string, repoId: number, access: Access) {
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
    write('post-receive', '#!/bin/sh\n# Written by the app on start (server/utils/pulls.ts): what a push changed, for the app to read.\nexec cat >> "$FORGE_PUSHED"\n')
    hooksDir = dir
  }
  const rules = protectionRules(repoId).map(r => ({ pattern: r.pattern, push: reaches(access, r.pushLevel), force: r.allowForcePush, delete: r.allowDeletion }))
  const pushed = join(tmpdir(), `kova-pushed-${randomBytes(8).toString('hex')}`)
  return { args: ['-c', `core.hooksPath=${dir}`], env: { FORGE_RULES: JSON.stringify(rules), FORGE_PUSHED: pushed }, pushed }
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
  if (ref === `refs/heads/${await defaultBranch(dir, await listRefs(dir))}`) {
    for (const c of commits)
      closeIssues(repo, [...c.message.matchAll(CLOSING)].map(m => Number(m[1])), userId, c.id)
  }
  if (ref.startsWith('refs/heads/') && !zero.test(old) && !zero.test(sha))
    await carryComments(dir, repo, ref.slice(11), old, sha).catch(error => console.warn(`[pulls] ${dir}: ${(error as Error).message}`))
  pushEvent(repo, moved, commits, userId)
  queuePushMirrors(repo.id)
  // A CI job's own push (its token) starts no workflows: a workflow that pushes would run forever (GitHub's rule).
  if (!ci)
    await actionsOnRefMoved(dir, repo, userId, moved, commits)
}

/**
 * A pull request's head moved from `old` to `sha`: its line comments on `old` whose lines this left alone follow them
 * to `sha` (moved by what changed above them), and so does their thread's "resolved". The others stay on `old`, which
 * marks them outdated, as GitHub does.
 */
async function carryComments(dir: string, repo: RepoRow, branch: string, old: string, sha: string) {
  const pulls = all<{ issueId: number, base: string }>(
    `SELECT p.issue_id AS issueId, p.base FROM pull_requests p JOIN issues i ON i.id = p.issue_id
     WHERE i.repo_id = ? AND p.head = ? AND p.merged_at IS NULL AND i.closed_at IS NULL`,
    repo.id,
    branch,
  )
  for (const pull of pulls) {
    const comments = all<{ id: number, path: string, line: number, startLine: number | null, side: string }>(
      `SELECT id, path, line, start_line AS startLine, side FROM comments
       WHERE issue_id = ? AND commit_sha = ? AND path IS NOT NULL AND line IS NOT NULL`,
      pull.issueId,
      old,
    )
    if (!comments.length)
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
    const moves: { id: number, path: string, side: string, line: number, to: [number, number], range: boolean }[] = []
    for (const c of comments) {
      const [a, b] = c.side === 'deletions' ? [oldBase, newBase] : [old, sha]
      const h = a && b ? await hunks(a, b, c.path) : null
      const to = h && moveLines(h, c.startLine ?? c.line, c.line)
      if (to)
        moves.push({ ...c, to, range: c.startLine !== null })
    }
    transaction(() => {
      for (const m of moves)
        run('UPDATE comments SET line = ?, start_line = ?, commit_sha = ? WHERE id = ?', m.to[1], m.range ? m.to[0] : null, sha, m.id)
      // A thread's line is part of its key: through negative lines, so one moving onto another's old line can't clash.
      // One that stayed (outdated) on the line another moves to gives way: the key has no commit to tell them apart.
      for (const m of new Map(moves.map(m => [`${m.path}\n${m.side}\n${m.line}`, m])).values())
        run('UPDATE resolved_threads SET line = ? WHERE issue_id = ? AND path = ? AND side = ? AND line = ?', -m.to[1], pull.issueId, m.path, m.side, m.line)
      run('UPDATE OR REPLACE resolved_threads SET line = -line WHERE issue_id = ? AND line < 0', pull.issueId)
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
}

export function findPull(issueId: number) {
  return one<PullRow>(
    `SELECT p.issue_id AS issueId, p.head, p.base, p.draft, p.head_sha AS headSha, p.merge_base AS mergeBase, p.merge_sha AS mergeSha,
       p.merged_at AS mergedAt, u.name AS mergedBy
     FROM pull_requests p LEFT JOIN users u ON u.id = p.merged_by WHERE p.issue_id = ?`,
    issueId,
  )
}

/** A ref's commit, or null. Refs here are refs/heads/<a branch name checked when saved> or refs/pull/<n>/head. */
async function refSha(dir: string, ref: string) {
  return (await git(dir, ['rev-parse', '--verify', '--quiet', `${ref}^{commit}`]).catch(() => '')).trim() || null
}

/** Commits on b that aren't on a, and the other way round. */
async function counts(dir: string, a: string, b: string) {
  const [behind = 0, ahead = 0] = (await git(dir, ['rev-list', '--left-right', '--count', `${a}...${b}`])).trim().split(/\s+/).map(Number)
  return { ahead, behind }
}

/** Each reviewer's last word: approved or changes requested. Its author's own reviews don't count. */
function reviews(issueId: number, authorId: number | null) {
  const rows = all<{ name: string, kind: string }>(
    `SELECT u.name, c.kind FROM comments c JOIN users u ON u.id = c.author_id
     WHERE c.issue_id = ? AND c.author_id IS NOT ? AND c.id = (
       SELECT max(id) FROM comments c2 WHERE c2.issue_id = c.issue_id AND c2.author_id = c.author_id AND c2.kind IN ('approved', 'changes_requested'))`,
    issueId,
    authorId,
  )
  return { approvals: rows.filter(r => r.kind === 'approved').map(r => r.name), changesRequested: rows.filter(r => r.kind === 'changes_requested').map(r => r.name) }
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
  const headNow = await refSha(dir, `refs/heads/${pull.head}`)
  const baseSha = await refSha(dir, `refs/heads/${pull.base}`)
  // A deleted head branch: what refs/pull/<n>/head kept.
  const headSha = merged ? pull.headSha : headNow ?? await refSha(dir, `refs/pull/${issue.number}/head`)
  // Kept current for those who fetch pull requests (git fetch origin pull/7/head).
  if (!merged && headNow)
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

  const { approvals, changesRequested } = reviews(issue.id, issue.authorId)
  const requiredApprovals = rule?.requiredApprovals ?? 0
  const checks = headSha ? commitChecks(repo.id, headSha) : []
  const requiredChecks = rule?.requiredChecks ?? []
  const mergeLevel = rule?.mergeLevel ?? 'write'
  const blocked = !user
    ? 'Sign in to merge'
    : repo.mirrorUrl
      ? `A mirror: its branches come from ${repo.mirrorUrl}`
      : !hasAccess(access, mergeLevel)
          ? `Only ${{ write: 'people with write access', maintain: 'maintainers', admin: 'admins' }[mergeLevel]} can merge into ${pull.base}`
          : state === 'conflicts'
            ? 'It has conflicts with the base branch'
            : state === 'gone'
              ? 'A branch it needs was deleted'
              : state === 'empty'
                ? 'Nothing to merge: the base already has these commits'
                : state !== 'clean'
                  ? `It's ${state}`
                  : pull.draft
                    ? 'It\'s still a draft'
                    : requiredApprovals && changesRequested.length
                      ? `${changesRequested.join(', ')} asked for changes`
                      : approvals.length < requiredApprovals
                        ? `It needs ${requiredApprovals - approvals.length} more ${requiredApprovals - approvals.length === 1 ? 'approval' : 'approvals'}`
                        : checksBlock(checks, requiredChecks)
  const headRule = ruleFor(rules, pull.head)
  const defaultBranchName = await defaultBranch(dir, await listRefs(dir))
  return {
    head: pull.head,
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
    requiredApprovals,
    checks,
    requiredChecks,
    blocked,
    canReview: !!user && user.id !== issue.authorId && hasAccess(access, 'write') && !merged && !issue.closedAt,
    canDeleteBranch: (merged || !!issue.closedAt) && !!headNow && hasAccess(access, 'write') && pull.head !== defaultBranchName && (!headRule || headRule.allowDeletion),
  }
}

/**
 * Merges a pull request into its base: a merge commit, one squashed commit, or its commits rebased on top. Checked
 * again first (someone may have pushed); the base moves only if it's still where it was. Closes the issues it says it
 * fixes.
 */
export async function mergePull(context: PullContext & { user: SessionUser }, method: 'merge' | 'squash' | 'rebase') {
  const { dir, repo, issue, pull, user } = context
  const detail = await pullDetail(context)
  if (detail.blocked)
    throw createError({ statusCode: 409, statusMessage: detail.blocked })
  const base = detail.baseSha!
  const head = detail.headSha!
  const mergeBase = detail.mergeBase!
  const me = { name: user.fullName || user.name, email: user.email }
  let sha: string | undefined
  if (method === 'rebase') {
    sha = await rebaseOnto(dir, pull.base, mergeBase, head, me)
    if (!sha)
      throw createError({ statusCode: 409, statusMessage: 'Its commits don\'t apply on the base one by one: merge or squash instead' })
  }
  else {
    const { tree } = await mergeTree(dir, base, head)
    if (method === 'squash') {
      const subjects = await git(dir, ['log', '--reverse', '--format=* %s', `${mergeBase}..${head}`])
      const author = issue.authorId ? one<{ name: string, email: string }>(`SELECT coalesce(nullif(full_name, ''), name) AS name, email FROM users WHERE id = ?`, issue.authorId) : undefined
      sha = await commitTree(dir, tree!, [base], `${issue.title} (#${issue.number})\n\n${subjects}`, author ?? me, me)
    }
    else {
      sha = await commitTree(dir, tree!, [base, head], `Merge pull request #${issue.number} from ${pull.head}\n\n${issue.title}\n`, me)
    }
  }
  await updateRef(dir, `refs/heads/${pull.base}`, sha, base).catch(() => {
    throw createError({ statusCode: 409, statusMessage: `${pull.base} moved while merging: try again` })
  })

  const messages = await git(dir, ['log', '--format=%B', `${mergeBase}..${head}`]).catch(() => '')
  const fixes = [...`${issue.title}\n${issue.body}\n${messages}`.matchAll(CLOSING)].map(m => Number(m[1]))
  transaction(() => {
    run('UPDATE pull_requests SET head_sha = ?, merge_base = ?, merge_sha = ?, merged_at = ?, merged_by = ? WHERE issue_id = ?', head, mergeBase, sha, now(), user.id, issue.id)
    run('UPDATE issues SET closed_at = ?, updated_at = ? WHERE id = ?', now(), now(), issue.id)
    run('INSERT INTO comments (issue_id, author_id, body, kind) VALUES (?, ?, ?, \'merged\')', issue.id, user.id, method)
    run('UPDATE repos SET pushed_at = ? WHERE id = ?', now(), repo.id)
    closeIssues(repo, fixes, user.id, `#${issue.number}`)
  })
  issueEvent(repo, issue.id, 'closed', user.id)
  await refMoved(dir, repo, user.id, { old: base, sha, ref: `refs/heads/${pull.base}` }).catch(() => {})
  return { sha }
}

/** A new pull request (its branches checked already) with refs/pull/<n>/head, and the event. Its number. */
export async function createPull(dir: string, repo: RepoRow, authorId: number, pr: { title: string, body: string, head: { name: string, commit: string }, base: string, draft?: boolean }) {
  const { number, id } = transaction(() => {
    const next = one<{ n: number }>('SELECT coalesce(max(number), 0) + 1 AS n FROM issues WHERE repo_id = ?', repo.id)!.n
    const id = insert('INSERT INTO issues (repo_id, number, title, body, author_id) VALUES (?, ?, ?, ?, ?)', repo.id, next, pr.title, pr.body, authorId)
    run('INSERT INTO pull_requests (issue_id, head, base, draft) VALUES (?, ?, ?, ?)', id, pr.head.name, pr.base, pr.draft ? 1 : 0)
    return { number: next, id }
  })
  await git(dir, ['update-ref', `refs/pull/${number}/head`, pr.head.commit])
  issueEvent(repo, id, 'opened', authorId)
  return number
}

/** The pull request named by the route's :number, as openIssue opens an issue; 404 for an issue that isn't one. */
export async function openPull(event: H3Event, need: Access = 'read') {
  const opened = await openIssue(event, need)
  const pull = findPull(opened.issue.id)
  if (!pull)
    throw createError({ statusCode: 404, statusMessage: 'No such pull request' })
  const { dir, repo, access, issue } = opened
  return { ...opened, pull, context: { dir, repo, access, issue, pull, user: event.context.user } as PullContext }
}

/** A branch by exact name (no ref expressions), or a 404 naming it. */
export async function openBranch(dir: string, name: string) {
  const ref = (await listRefs(dir)).find(r => r.kind === 'branch' && r.name === name)
  if (!ref)
    throw createError({ statusCode: 404, statusMessage: `No branch ${name}` })
  return ref
}

// ponytail: past this a diff says it's too big; per-file patches on demand if huge pull requests matter.
const MAX_PATCH = 8 * 1024 * 1024

/** The diff from the merge base to the head, as a pull request shows it; null when too big. */
export async function rangePatch(dir: string, from: string, to: string) {
  return git(dir, ['diff', '--find-renames', '--no-color', '--no-ext-diff', '--no-textconv', from, to], { maxBuffer: MAX_PATCH })
    .catch((error: { code?: string }) => {
      if (error.code === 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER')
        return null
      throw error
    })
}
