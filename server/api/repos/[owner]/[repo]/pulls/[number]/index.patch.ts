import { z } from 'zod'

const body = z.object({ draft: z.boolean().optional(), base: z.string().min(1).optional(), reviewers: z.array(z.string()).max(20).optional() })

/**
 * Marks a pull request ready for review, or back to draft, changes the branch it goes into, or who is asked for a
 * review: its author or people with write access.
 */
export default defineEventHandler(async event => {
  const user = requireUser(event)
  const { issue, access, pull, dir, repo } = await openPull(event)
  if (issue.authorId !== user.id && !hasAccess(access, 'write'))
    throw createError({ statusCode: 403, message: t('You need write access to this repository') })
  const { draft, base, reviewers } = await readValidatedBody(event, body.parse)
  if (base !== undefined && base !== pull.base) {
    if (issue.closedAt)
      throw createError({ statusCode: 409, message: t('The pull request is closed') })
    const to = await openBranch(dir, base)
    if (to.name === pull.head && !pull.headOwner)
      throw createError({ statusCode: 400, message: t('Pick two different branches') })
    const like = openPullLike(repo.id, pull, to.name)
    if (like)
      throw createError({ statusCode: 409, message: t('#{number} already asks to merge {name} into {name2}', { number: like, name: headLabel(pull), name2: to.name }) })
    // Agreed to for the other branch: off before anything else may set it going.
    setAutoMerge(issue.id, null)
    await changeBase(dir, repo, issue.id, { name: pull.base, commit: (await refSha(dir, `refs/heads/${pull.base}`)) ?? '' }, to.name, user.id)
  }
  if (reviewers) {
    if (pull.mergedAt || issue.closedAt)
      throw createError({ statusCode: 409, message: t('The pull request is closed') })
    askReviewers(repo, issue, reviewers, user.id)
  }
  if (draft !== undefined)
    run('UPDATE pull_requests SET draft = ? WHERE issue_id = ?', draft ? 1 : 0, issue.id)
  if (draft === false) {
    if (pull.draft) {
      await askCodeOwners(dir, repo, issue.id, user.id)
      actionsOnPull(repo, issue.id, 'ready_for_review', user.id)
    }
    await tryAutoMerge(issue.id)
  }
  return { ok: true }
})
