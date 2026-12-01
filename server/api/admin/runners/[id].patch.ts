import { z } from 'zod'

const body = z.object({ priority: z.number().int().min(-10).max(10) })

/** A runner's priority: jobs wait a moment for an idle one ranked higher (preferred, normal, fallback). */
export default defineEventHandler(async event => {
  requireAdmin(event)
  const { priority } = await readValidatedBody(event, body.parse)
  run('UPDATE action_runners SET priority = ? WHERE id = ?', priority, Number(getRouterParam(event, 'id')))
  return { ok: true }
})
