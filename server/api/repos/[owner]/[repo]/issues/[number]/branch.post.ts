import { z } from 'zod'

const body = z.object({ name: z.string().trim().min(1).max(200), from: z.string().min(1) })

/** A branch for working on an issue (GitLab's "Create branch"), from another branch's tip. For those with write access. */
export default defineEventHandler(async event => {
  const user = requireUser(event)
  const { repo, dir, access } = await openIssue(event)
  const { name, from } = await readValidatedBody(event, body.parse)
  if (!await isRefName(`refs/heads/${name}`))
    throw createError({ statusCode: 400, message: $t('"{name}" can\'t be a branch name', { name }) })
  // As a push of it would be judged: write access, not a mirror, not a protected name.
  if (!canPushTo(repo.id, access, name))
    throw createError({ statusCode: 403, message: $t('You can\'t make a branch {name} here', { name }) })
  const start = await openBranch(dir, from)
  await updateRef(dir, `refs/heads/${name}`, start.commit, '').catch(() => {
    throw createError({ statusCode: 409, message: $t('There is a branch {name} already', { name }) })
  })
  await refMoved(dir, repo, user.id, { old: '0'.repeat(40), sha: start.commit, ref: `refs/heads/${name}` }).catch(() => {})
  return { name }
})
