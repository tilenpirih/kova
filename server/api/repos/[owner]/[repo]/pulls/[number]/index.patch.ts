import { z } from 'zod'

const body = z.object({ draft: z.boolean() })

/** Marks a pull request ready for review, or back to draft: its author or people with write access. */
export default defineEventHandler(async event => {
  const user = requireUser(event)
  const { issue, access } = await openPull(event)
  if (issue.authorId !== user.id && !hasAccess(access, 'write'))
    throw createError({ statusCode: 403, statusMessage: 'You need write access to this repository' })
  const { draft } = await readValidatedBody(event, body.parse)
  run('UPDATE pull_requests SET draft = ? WHERE issue_id = ?', draft ? 1 : 0, issue.id)
  return { ok: true }
})
