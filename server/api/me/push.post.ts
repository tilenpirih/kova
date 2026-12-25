import { z } from 'zod'

const body = z.object({
  endpoint: z.url({ protocol: /^https$/ }).max(2000),
  keys: z.object({ p256dh: z.string().min(80).max(200), auth: z.string().min(16).max(64) }),
})

/** This browser gets your notifications as pushes, while you're signed in there. Its push service is on the internet (only admins may point it in). */
export default defineEventHandler(async event => {
  const user = requireUser(event)
  const { endpoint, keys } = await readValidatedBody(event, body.parse)
  if (!user.isAdmin && !await isPublicHost(new URL(endpoint).hostname))
    throw createError({ statusCode: 400, message: t('That push service isn\'t on the internet') })
  run(
    `INSERT INTO push_subscriptions (user_id, endpoint, p256dh, auth, session) VALUES (?, ?, ?, ?, (SELECT token_hash FROM sessions WHERE rowid = ?))
     ON CONFLICT (endpoint) DO UPDATE SET user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth, session = excluded.session`,
    user.id,
    endpoint,
    keys.p256dh,
    keys.auth,
    event.context.sessionId ?? null,
  )
  return { ok: true }
})
