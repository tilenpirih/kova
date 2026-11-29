import { z } from 'zod'

const body = z.object({
  path: z.string().min(1).max(1000),
  side: z.enum(['additions', 'deletions']),
  line: z.number().int().min(1),
  resolved: z.boolean(),
})

/** Marks a review thread (the comments on one line) resolved, or not: people with write access, and its author. */
export default defineEventHandler(async event => {
  const user = requireUser(event)
  const { issue, access } = await openPull(event)
  if (!hasAccess(access, 'write') && issue.authorId !== user.id)
    throw createError({ statusCode: 403, statusMessage: 'Only its author and people with write access resolve threads' })
  const input = await readValidatedBody(event, body.parse)
  if (!one('SELECT 1 FROM comments WHERE issue_id = ? AND path = ? AND side = ? AND line = ?', issue.id, input.path, input.side, input.line))
    throw createError({ statusCode: 404, statusMessage: 'No thread there' })
  if (input.resolved)
    run('INSERT OR REPLACE INTO resolved_threads (issue_id, path, side, line, user_id) VALUES (?, ?, ?, ?, ?)', issue.id, input.path, input.side, input.line, user.id)
  else
    run('DELETE FROM resolved_threads WHERE issue_id = ? AND path = ? AND side = ? AND line = ?', issue.id, input.path, input.side, input.line)
  return { ok: true }
})
