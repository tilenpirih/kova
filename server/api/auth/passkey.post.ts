import type { AuthenticationResponseJSON } from '@simplewebauthn/server'
import { z } from 'zod'

const body = z.object({ response: z.looseObject({ id: z.string(), type: z.literal('public-key') }) })

/** Signs in with a passkey (after options.post.ts). It checked who holds the device, so no two-factor code is asked. */
export default defineEventHandler(async event => {
  rateLimit(event, `login:${clientIp(event)}`, 20, 15)
  const { response } = await readValidatedBody(event, body.parse)
  const userId = await passkeySignIn(event, response as unknown as AuthenticationResponseJSON)
  const user = one<{ name: string, disabled: string | null }>('SELECT name, disabled_at AS disabled FROM users WHERE id = ?', userId)!
  if (user.disabled) {
    auditFailedSignIn(event, user.name, 'disabled')
    throw createError({ statusCode: 403, message: $t('This account is turned off. Ask an admin.') })
  }
  startSession(event, userId, 'passkey')
  return { ok: true }
})
