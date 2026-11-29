import { z } from 'zod'

const body = z.object({
  startedAt: z.iso.datetime({ offset: true }).optional(),
  seconds: z.number().int().min(60).max(24 * 3600).optional(),
  note: z.string().trim().max(500).optional(),
})

/** Corrects a time entry: when it started, how long, the note. Its own person's, or anyone's for the repo's admins. */
export default defineEventHandler(async event => {
  const user = requireUser(event)
  const entry = one<{ id: number, userId: number, owner: string, repo: string }>(
    `SELECT t.id, t.user_id AS userId, o.name AS owner, r.name AS repo FROM time_entries t JOIN issues i ON i.id = t.issue_id
     JOIN repos r ON r.id = i.repo_id JOIN users o ON o.id = r.owner_id WHERE t.id = ?`,
    Number(getRouterParam(event, 'id')),
  )
  const repo = entry && findRepo(entry.owner, entry.repo)
  if (!entry || !repo || (entry.userId !== user.id && !hasAccess(accessTo(repo, user), 'admin')))
    throw createError({ statusCode: 404, statusMessage: 'No such time entry' })
  const input = await readValidatedBody(event, body.parse)
  run(
    'UPDATE time_entries SET started_at = coalesce(?, started_at), seconds = coalesce(?, seconds), note = coalesce(?, note) WHERE id = ?',
    input.startedAt ? new Date(input.startedAt).toISOString().replace(/\.\d+Z$/, 'Z') : null,
    input.seconds ?? null,
    input.note ?? null,
    entry.id,
  )
  return { ok: true }
})
