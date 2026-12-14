import { z } from 'zod'

const query = z.object({ page: z.coerce.number().int().min(1).default(1) })

/** Settings → Security: your own security log, what you did and what was done to your account (sign-ins, failed ones). */
export default defineEventHandler(async event => {
  const user = requireUser(event)
  const { page } = await getValidatedQuery(event, query.parse)
  return auditPage(`(actor_id = ? OR (target_type = 'user' AND target_id = ?))`, [user.id, user.id], page)
})
