import { z } from 'zod'

const body = z.object({ endpoint: z.string().max(2000) })

/** This browser stops getting pushes. */
export default defineEventHandler(async event => {
  const user = requireUser(event)
  const { endpoint } = await readValidatedBody(event, body.parse)
  run('DELETE FROM push_subscriptions WHERE user_id = ? AND endpoint = ?', user.id, endpoint)
  return { ok: true }
})
