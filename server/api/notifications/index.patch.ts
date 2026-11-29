import { z } from 'zod'

const body = z.object({
  /** These; or none given, all of yours. */
  ids: z.array(z.number().int()).max(500).optional(),
  read: z.boolean().default(true),
})

/** Marks notifications read (or unread again). */
export default defineEventHandler(async event => {
  const user = requireUser(event)
  const input = await readValidatedBody(event, body.parse)
  const ids = input.ids ?? []
  run(
    `UPDATE notifications SET read_at = ? WHERE user_id = ? ${input.ids ? `AND id IN (${ids.map(() => '?').join(', ') || 'NULL'})` : ''}`,
    input.read ? now() : null,
    user.id,
    ...ids,
  )
  return { ok: true }
})
