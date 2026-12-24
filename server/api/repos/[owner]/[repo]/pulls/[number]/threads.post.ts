import { z } from 'zod'

const body = z.object({
  path: z.string().min(1).max(1000),
  side: z.enum(['additions', 'deletions']),
  line: z.number().int().min(1),
  // The head its comments are on (null: imported ones their forge gave none): an outdated thread on the same line
  // number is another one.
  commitSha: z.string().regex(/^[0-9a-f]{40}(?:[0-9a-f]{24})?$/).nullable(),
  resolved: z.boolean(),
})

/** Marks a review thread (the comments on one line) resolved, or not: people with write access, and its author. */
export default defineEventHandler(async event => {
  const user = requireUser(event)
  const { issue, access } = await openPull(event)
  if (!hasAccess(access, 'write') && issue.authorId !== user.id)
    throw createError({ statusCode: 403, message: t('Only its author and people with write access resolve threads') })
  const input = await readValidatedBody(event, body.parse)
  const thread = [issue.id, input.path, input.side, input.line, input.commitSha ?? '']
  if (!one('SELECT 1 FROM comments WHERE issue_id = ? AND path = ? AND side = ? AND line = ? AND coalesce(commit_sha, \'\') = ?', ...thread))
    throw createError({ statusCode: 404, message: t('No thread there') })
  if (input.resolved) {
    run('INSERT OR REPLACE INTO resolved_threads (issue_id, path, side, line, commit_sha, user_id) VALUES (?, ?, ?, ?, ?, ?)', ...thread, user.id)
    // The last one a merge waited for, perhaps.
    await tryAutoMerge(issue.id)
  }
  else {
    run('DELETE FROM resolved_threads WHERE issue_id = ? AND path = ? AND side = ? AND line = ? AND commit_sha = ?', ...thread)
  }
  return { ok: true }
})
