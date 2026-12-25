import { z } from 'zod'

const body = z.object({
  how: z.enum(['pick', 'revert']),
  branch: z.string().min(1).max(200),
  /** A new branch from `branch` instead, to open a pull request with. */
  newBranch: z.string().trim().max(200).optional(),
})

/** Cherry-picks a commit onto a branch, or reverts it there: one commit more (protection rules apply). */
export default defineEventHandler(async event => {
  const user = requireUser(event)
  const { repo, access, dir } = await openRepo(event, 'write')
  const sha = await openCommit(dir, getRouterParam(event, 'sha') ?? '')
  const { how, branch, newBranch } = await readValidatedBody(event, body.parse)
  const { commit: tip } = await openBranch(dir, branch)
  const target = await openTarget(dir, repo, access, branch, newBranch)
  const parent = (await git(dir, ['rev-parse', '--verify', '--quiet', `${sha}^1`]).catch(() => '')).trim()
  if (!parent)
    throw createError({ statusCode: 400, message: t('The repository\'s first commit has nothing before it to compare with') })
  const made = await transplant(dir, how, { sha, parent }, tip, { name: user.fullName || user.name, email: user.email })
  if (made === null)
    throw createError({ statusCode: 409, message: t('{branch} has other changes to the same lines: do it locally', { branch }) })
  if (!made)
    throw createError({ statusCode: 400, message: how === 'pick' ? t('{branch} has these changes already', { branch }) : t('{branch} doesn\'t have these changes', { branch }) })
  await updateRef(dir, `refs/heads/${target}`, made, newBranch ? '' : tip).catch(() => {
    throw createError({ statusCode: 409, message: t('{target} has changed meanwhile: try again', { target }) })
  })
  run('UPDATE repos SET pushed_at = ? WHERE id = ?', now(), repo.id)
  await refMoved(dir, repo, user.id, { old: newBranch ? '0'.repeat(made.length) : tip, sha: made, ref: `refs/heads/${target}` }).catch(() => {})
  return { branch: target, commit: made }
})
