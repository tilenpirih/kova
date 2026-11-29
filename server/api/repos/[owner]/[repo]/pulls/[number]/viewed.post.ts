import { z } from 'zod'

const body = z.object({
  path: z.string().min(1).max(1000),
  /** The version seen, from the diff's index line; null: not viewed any more. */
  blob: z.string().regex(/^[0-9a-f]{4,64}$/).nullable(),
})

/** Marks a file of a pull request viewed (at this version) or not, for you. */
export default defineEventHandler(async event => {
  const user = requireUser(event)
  const { issue } = await openPull(event)
  const input = await readValidatedBody(event, body.parse)
  if (input.blob)
    run('INSERT OR REPLACE INTO pull_views (user_id, issue_id, path, blob) VALUES (?, ?, ?, ?)', user.id, issue.id, input.path, input.blob)
  else
    run('DELETE FROM pull_views WHERE user_id = ? AND issue_id = ? AND path = ?', user.id, issue.id, input.path)
  return { ok: true }
})
