import type { RegistrationResponseJSON } from '@simplewebauthn/server'
import { z } from 'zod'

const body = z.object({ response: z.looseObject({ id: z.string(), type: z.literal('public-key') }), name: z.string().trim().max(60).optional() })

/** Adds the passkey the device made (after options.post.ts). */
export default defineEventHandler(async event => {
  const user = requireConfirmed(event)
  const input = await readValidatedBody(event, body.parse)
  const name = input.name || deviceName(getHeader(event, 'user-agent') ?? '')
  return { id: await addPasskey(event, user, input.response as unknown as RegistrationResponseJSON, name) }
})
