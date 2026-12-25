import { z } from 'zod'

const body = z.object({
  name: z.string().trim().min(1).max(100),
  // all: whatever you can; write: that but for your account and the site's administration; read: nothing changes.
  scope: z.enum(['all', 'write', 'read']).default('all'),
  expiresAt: tokenExpiry,
})

/** A new personal access token. It's shown once, here; only its hash is kept. */
export default defineEventHandler(async event => {
  const user = requireUser(event)
  const { name, scope, expiresAt } = await readValidatedBody(event, body.parse)
  const token = addToken(user.id, name, scope, expiresAt)
  audit(event, 'auth.token_created', userTarget(user), { name, scope, expiresAt })
  return { token }
})
