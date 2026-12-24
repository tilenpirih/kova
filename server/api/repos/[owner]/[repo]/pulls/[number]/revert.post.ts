/**
 * Reverts a merged pull request: one commit on top of its base that undoes it (all its commits, however it was
 * merged), on a new branch, in a new pull request to review and merge. For those with write access.
 */
export default defineEventHandler(async event => {
  const user = requireUser(event)
  const { repo, dir, issue, pull } = await openPull(event, 'write')
  if (!pull.mergeSha || !pull.headSha || !pull.mergeBase)
    throw createError({ statusCode: 400, message: t('Only a merged pull request can be reverted') })
  // Where the base was before it went in: a merge or squash commit's first parent, or before its rebased commits.
  // Kept since migration 50; for one merged before, worked out: a rebase leaves out commits the base had already.
  const kept = one<{ sha: string | null }>('SELECT base_sha AS sha FROM pull_requests WHERE issue_id = ?', issue.id)?.sha
  const method = one<{ body: string }>(`SELECT body FROM comments WHERE issue_id = ? AND kind = 'merged' ORDER BY id DESC`, issue.id)?.body
  const count = method === 'rebase' ? Number((await git(dir, ['rev-list', '--count', `${pull.mergeBase}..${pull.headSha}`])).trim()) : 1
  const before = (await git(dir, ['rev-parse', '--verify', '--quiet', kept ? `${kept}^{commit}` : `${pull.mergeSha}~${count}^{commit}`]).catch(() => '')).trim()
  const base = await openBranch(dir, pull.base)
  if (!before)
    throw createError({ statusCode: 409, message: t('Its merge isn\'t in this repository anymore') })
  // Three-way: from the merge to what was before it, applied to the base as it is now.
  const tree = await git(dir, ['merge-tree', '--write-tree', '--name-only', '--no-messages', '--merge-base', pull.mergeSha, base.commit, before])
    .then(out => out.trim(), () => undefined)
  if (!tree)
    throw createError({ statusCode: 409, message: t('Later changes on {base} touch the same lines: revert it locally', { base: pull.base }) })
  const me = { name: user.fullName || user.name, email: user.email }
  const sha = await commitTree(dir, tree, [base.commit], `Revert "${issue.title}"\n\nThis reverts #${issue.number}.\n`, me) // i18n: commit message and title as git words a revert
  const taken = new Set((await listRefs(dir)).filter(r => r.kind === 'branch').map(r => r.name))
  let name = `revert-${issue.number}-${pull.head}`.replace(/[^\w./-]+/g, '-')
  for (let i = 2; taken.has(name); i++)
    name = `revert-${issue.number}-${i}`
  await updateRef(dir, `refs/heads/${name}`, sha, '')
  await refMoved(dir, repo, user.id, { old: '0'.repeat(40), sha, ref: `refs/heads/${name}` }).catch(() => {})
  const number = await createPull(dir, repo, user.id, { title: `Revert "${issue.title}"`, body: `Reverts #${issue.number}.`, head: { name, commit: sha }, base: pull.base }) // i18n: as git words a revert
  return { number }
})
