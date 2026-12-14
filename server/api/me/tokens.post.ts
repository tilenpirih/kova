import { randomBytes } from 'node:crypto'
import { z } from 'zod'

const body = z.object({ name: z.string().trim().min(1).max(100) })

/** A new personal access token. It's shown once, here; only its hash is kept. */
export default defineEventHandler(async event => {
  const user = requireUser(event)
  const { name } = await readValidatedBody(event, body.parse)
  const token = `gt_${randomBytes(24).toString('base64url')}`
  insert('INSERT INTO tokens (user_id, name, token_hash) VALUES (?, ?, ?)', user.id, name, hashToken(token))
  audit(event, 'auth.token_created', userTarget(user), { name })
  return { token }
})
