import { z } from 'zod'

const body = z.object({
  name: z.string().trim().min(1).max(60),
  color: z.union([z.literal(''), z.string().regex(/^#[0-9a-f]{6}$/i)]),
  style: z.enum(['tonalSpot', 'vibrant', 'expressive', 'fidelity', 'neutral', 'monochrome']),
  registration: z.enum(['open', 'closed']),
})

export default defineEventHandler(async event => {
  requireAdmin(event)
  return saveSite(await readValidatedBody(event, body.parse))
})
