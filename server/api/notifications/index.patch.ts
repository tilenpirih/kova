import { z } from 'zod'

const body = z.object({
  /** These; or none given, all of yours, or those of a reason or a repository (owner/name). */
  ids: z.array(z.number().int()).max(500).optional(),
  reason: z.string().max(50).optional(),
  repo: z.string().max(300).optional(),
  read: z.boolean().default(true),
})

/** Marks notifications read (or unread again). */
export default defineEventHandler(async event => {
  const user = requireUser(event)
  const input = await readValidatedBody(event, body.parse)
  const ids = input.ids ?? []
  const only = filterNotifications(input)
  run(
    `UPDATE notifications AS n SET read_at = ? WHERE user_id = ? AND ${only.where} ${input.ids ? `AND id IN (${ids.map(() => '?').join(', ') || 'NULL'})` : ''}`,
    input.read ? now() : null,
    user.id,
    ...only.params,
    ...ids,
  )
  return { ok: true }
})
